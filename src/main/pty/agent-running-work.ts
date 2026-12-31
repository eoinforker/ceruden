import { getRegisteredPtyPid } from '../memory/pty-registry'
import { getPtySshConnectionId } from '../ipc/pty/provider/registry'
import { readFreshProcessTable } from './process-retirement/pty-descendant-fresh-table'

/** One process; `terminal` is its terminal's foreground group, null without a terminal or on Windows. */
export type TerminalProcess = {
  pid: number
  ppid: number
  startedAtMs: number
  terminal: number | null
  name?: string
}

// Helpers an agent starts for itself come up with it; anything later may be a command it left running.
const AGENT_STARTUP_MS = 5_000
const WINDOWS_TICKS_PER_MS = 10_000n
// A Linux machine's processes are not in the Windows table.
const HIDDEN_PROCESS_HOSTS = /^wsl/i

/** True only when the terminal holds its shell and one agent, with nothing started since. */
export function terminalHoldsOnlyItsAgent(
  processes: readonly TerminalProcess[],
  shellPid: number
): boolean {
  const shell = processes.find(({ pid }) => pid === shellPid)
  const children = Map.groupBy(processes, ({ ppid }) => ppid)
  // Windows keeps a dead parent's PID on its children, so a reused PID can claim older processes.
  const childrenOf = (parent: TerminalProcess): TerminalProcess[] =>
    (children.get(parent.pid) ?? []).filter(
      ({ pid, startedAtMs }) => pid !== parent.pid && !(startedAtMs < parent.startedAtMs)
    )
  const [agent, ...others] = shell ? childrenOf(shell) : []
  if (!shell || !agent || others.length > 0) {
    return false
  }
  const tree = new Set([shell, agent])
  for (const parent of tree) {
    if (parent !== shell) {
      childrenOf(parent).forEach((child) => tree.add(child))
    }
  }
  return (
    [...tree].every(
      ({ startedAtMs, name }) =>
        startedAtMs <= agent.startedAtMs + AGENT_STARTUP_MS &&
        !HIDDEN_PROCESS_HOSTS.test(name ?? '')
    ) &&
    // Left the tree but still tied to this terminal, as with `command & disown`.
    (shell.terminal === null ||
      processes.every((process) => process.terminal !== shell.terminal || tree.has(process)))
  )
}

async function readTerminalProcesses(): Promise<TerminalProcess[]> {
  if (process.platform === 'win32') {
    const { enumerateWindowsProcessResources } =
      await import('../memory/windows-process-resource-collector')
    const rows = await enumerateWindowsProcessResources({
      trackCpu: false,
      withNames: true,
      withStartTimes: true
    })
    return rows.map(({ pid, ppid, name, startTicks }) => ({
      pid,
      ppid,
      name,
      terminal: null,
      startedAtMs: startTicks === undefined ? Number.NaN : Number(startTicks / WINDOWS_TICKS_PER_MS)
    }))
  }
  const { rows } = await readFreshProcessTable()
  return rows
    .filter((row) => !row.zombie)
    .map(({ pid, ppid, startedAt, tpgid }) => ({
      pid,
      ppid,
      startedAtMs: Date.parse(startedAt),
      terminal: tpgid !== undefined && tpgid > 0 ? tpgid : null
    }))
}

/** Whether stopping this terminal's idle agent could stop anything else. Not knowing counts as yes. */
export async function agentMayHaveRunningWork(ptyId: string): Promise<boolean> {
  const shellPid = getRegisteredPtyPid(ptyId)
  if (shellPid === null || getPtySshConnectionId(ptyId)) {
    return true
  }
  try {
    return !terminalHoldsOnlyItsAgent(await readTerminalProcesses(), shellPid)
  } catch {
    return true
  }
}
