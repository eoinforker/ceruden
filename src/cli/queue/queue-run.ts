// `ceru queue -- <command>`: waits its turn, then runs the command here, in the caller's terminal.
import type { ChildProcess } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { runProcess, spawnProcess } from '@ceruden/process-host'
import {
  QUEUED_COMMAND_ENV,
  waitingOn,
  type QueuedCommand
} from '../../shared/command-queue/command-queue'
import { CommandQueueFiles } from '../../shared/command-queue/command-queue-files'
import {
  childrenByParent,
  descendants
} from '../../shared/process-observation/tables/process-tree-walk'
import { terminateWindowsLoginProcessTree } from '../accounts/interactive-login-interruption'
import { prepareMcpCommandLaunch } from '../mcp/mcp-command-launch'
import { RuntimeClientError } from '../runtime/connection/types'
import { queueRunOptions } from './queue-run-options'

const LOOK_AGAIN_MS = 500
const KILL_AFTER_MS = 5_000
/** Nothing ran: the wait was too long. */
export const NEVER_STARTED_EXIT = 75

const say = (line: string): void => {
  process.stderr.write(`ceru queue: ${line}\n`)
}

/** The project's folder, so that two chats in one checkout take turns. */
function projectFolder(cwd: string): string {
  for (let folder = cwd; ; folder = dirname(folder)) {
    if (existsSync(join(folder, '.git'))) {
      return folder
    }
    if (dirname(folder) === folder) {
      return cwd
    }
  }
}

const minutes = (since: number): string => {
  const passed = Math.floor((Date.now() - since) / 60_000)
  return passed < 1 ? 'just started' : `${passed} min so far`
}

function shownCommand(command: string): string {
  return command.length > 80 ? `${command.slice(0, 79)}…` : command
}

export async function runQueued(argv: readonly string[], cwd: string): Promise<number> {
  const { command, lane, maxWaitMs } = queueRunOptions(argv)
  if (process.env.CERUDEN_CLI_CWD) {
    throw new RuntimeClientError(
      'invalid_argument',
      'The queue is for commands on this computer, and yours runs on another one. Run it directly.'
    )
  }
  const launch = prepareLaunch(command, cwd)
  if (process.env[QUEUED_COMMAND_ENV]) {
    return (await new RunningCommand(launch, cwd).done).code
  }
  const queue = new CommandQueueFiles()
  const mine = await queue.add({
    command: command.join(' '),
    folder: cwd,
    lane: lane ?? projectFolder(cwd)
  })
  const interrupted = new AbortController()
  const signals: [NodeJS.Signals, number][] = [
    ['SIGINT', 130],
    ['SIGTERM', 143],
    ['SIGHUP', 129]
  ]
  let running: RunningCommand | null = null
  const handlers = signals.map(([signal, code]) => {
    const handler = (): void => {
      if (running) {
        running.signalled(signal)
      } else {
        interrupted.abort(code)
      }
    }
    process.on(signal, handler)
    return () => process.off(signal, handler)
  })
  try {
    const refused = await waitForTurn(queue, mine, maxWaitMs, interrupted.signal)
    if (refused !== null) {
      return refused
    }
    running = new RunningCommand(launch, cwd)
    return await finished(queue, mine.id, running)
  } finally {
    handlers.forEach((off) => off())
    await queue.finish(mine.id)
  }
}

/** Null once it is this command's turn; otherwise the exit code of one that never ran. */
async function waitForTurn(
  queue: CommandQueueFiles,
  mine: QueuedCommand,
  maxWaitMs: number | null,
  interrupted: AbortSignal
): Promise<number | null> {
  let told = false
  for (;;) {
    if (interrupted.aborted) {
      return Number(interrupted.reason)
    }
    if ((await queue.heartbeat(mine.id)).stopAsked) {
      say('taken out of the queue. The command never ran.')
      return 130
    }
    const { started, commands } = await queue.start(mine.id)
    if (started) {
      return null
    }
    const ahead = waitingOn(commands, mine.id)
    if (!told && ahead) {
      told = true
      const state = ahead.startedAt === undefined ? 'also waiting' : minutes(ahead.startedAt)
      say(`waiting for "${shownCommand(ahead.command)}" in ${ahead.folder} (${state}).`)
    }
    if (maxWaitMs !== null && Date.now() - mine.queuedAt > maxWaitMs) {
      say('waited as long as --max-wait allows. The command never ran.')
      return NEVER_STARTED_EXIT
    }
    await sleep(LOOK_AGAIN_MS)
  }
}

async function finished(
  queue: CommandQueueFiles,
  id: string,
  running: RunningCommand
): Promise<number> {
  let over = false
  const done = running.done.finally(() => (over = true))
  while (!over) {
    await Promise.race([done, sleep(LOOK_AGAIN_MS)])
    if (!over && (await queue.heartbeat(id)).stopAsked) {
      say('stopped.')
      await running.stop('SIGTERM')
      return 130
    }
  }
  return (await done).code
}

function prepareLaunch(
  command: readonly string[],
  cwd: string
): ReturnType<typeof prepareMcpCommandLaunch> {
  const [first = '', ...rest] = command
  const env = { [QUEUED_COMMAND_ENV]: '1' }
  // One quoted argument is a line for the shell, such as "pnpm test && pnpm build".
  if (rest.length === 0 && /\s/.test(first)) {
    if (process.platform === 'win32') {
      throw new RuntimeClientError(
        'invalid_argument',
        'On Windows, write the command as separate words after --.'
      )
    }
    return prepareMcpCommandLaunch({ command: '/bin/sh', args: ['-c', first], env }, cwd, {
      preserveUserDataPath: true
    })
  }
  return prepareMcpCommandLaunch({ command: first, args: rest, env }, cwd, {
    preserveUserDataPath: true
  })
}

class RunningCommand {
  private readonly child: ChildProcess
  readonly done: Promise<{ code: number }>

  constructor(launch: ReturnType<typeof prepareMcpCommandLaunch>, cwd: string) {
    const child = spawnProcess({ ...launch, cwd, stdio: 'inherit' })
    this.child = child
    this.done = new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('exit', (code, signal) =>
        resolve({ code: code ?? (signal === 'SIGINT' ? 130 : 143) })
      )
    })
  }

  signalled(signal: NodeJS.Signals): void {
    // Ctrl+C in a terminal already reaches the command itself; twice means "quit now" to many.
    if (signal !== 'SIGINT' || !process.stdin.isTTY) {
      void this.stop(signal)
    }
  }

  async stop(signal: NodeJS.Signals): Promise<void> {
    const { pid } = this.child
    if (pid === undefined) {
      return
    }
    if (process.platform === 'win32') {
      await terminateWindowsLoginProcessTree(pid)
      return
    }
    const tree = await processTree(pid)
    signalAll(tree, signal)
    const ended = this.done.then(
      () => true,
      () => true
    )
    if (!(await Promise.race([ended, sleep(KILL_AFTER_MS, false, { ref: false })]))) {
      signalAll(tree, 'SIGKILL')
    }
  }
}

function signalAll(pids: readonly number[], signal: NodeJS.Signals): void {
  for (const pid of pids) {
    try {
      process.kill(pid, signal)
    } catch {
      // Already gone.
    }
  }
}

/** The process and all it started; a shell passes no signal on to what it runs. */
async function processTree(root: number): Promise<number[]> {
  const { stdout } = await runProcess({ program: 'ps', args: ['-A', '-o', 'pid=,ppid='] })
  const parents = stdout.split('\n').flatMap((line): [number, number][] => {
    const [pid, parent] = line.trim().split(/\s+/).map(Number)
    return pid && parent !== undefined ? [[pid, parent]] : []
  })
  return [root, ...descendants(childrenByParent(parents), root)]
}
