// SSH DefaultShell may be cmd.exe or PowerShell; commands must parse identically in both.
import { currentCerudendFence } from '../activation/cerudend-activation-fence-scope'
import { CERUDEND_WINDOWS_FENCE_ARG } from '../host-state/cerudend-windows-host-fence-ops'
import {
  CERUDEND_NODE_RUNTIME_DIR_PREFIX,
  CERUDEND_NODE_RUNTIME_WINDOWS_EXECUTABLE,
  CERUDEND_RUNTIMES_DIRNAME
} from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import {
  pinnedNodeRuntimeAsset,
  type NodeRuntimeTarget
} from '../../../shared/node-runtime/node-runtime-pin'
import { randomUUID } from 'node:crypto'
import type { CerudendHostTransport } from './cerudend-host-transport'
import {
  execCommand,
  isUnconfirmedSshCommandTermination
} from '../../ssh/remote-exec/remote-exec-command'
import { RELAY_REMOTE_DIR } from './remote-install-root'
import {
  joinRemotePath,
  remoteDirname,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import { quotePowerShellLiteral as powerShellLiteral } from '../../../shared/shell/launch/powershell-native-argument'
import { CERUDEND_WINDOWS_COMMAND_LINE_UNSAFE_CODE } from '../../cerudend/diagnostics/cerudend-host-unavailable'
import {
  CERUDEND_WINDOWS_HOST_SCRIPT,
  CERUDEND_WINDOWS_HOST_SCRIPT_FILENAME,
  CERUDEND_WINDOWS_HOST_SCRIPT_PRESENT,
  type CerudendWindowsHostOp
} from '../host-state/cerudend-windows-host-script'

const BARE_EXECUTABLE = /^[A-Za-z]:\\[A-Za-z0-9._+~\\-]*$/u
// Leading digits are quoted: PowerShell would read `1e5` as a number and pass `100000`.
const BARE_ARGUMENT = /^[A-Za-z-][A-Za-z0-9._:+=/\\-]*$/u
// cmd.exe expands %; PowerShell expands $, backticks and typographic quotes inside double quotes.
const UNQUOTABLE = /["%$`\r\n\u201C\u201D\u201E\u2018\u2019\u201A\u201B]/u

export class CerudendWindowsCommandLineError extends Error {
  readonly code = CERUDEND_WINDOWS_COMMAND_LINE_UNSAFE_CODE
  constructor(value: string) {
    super(
      `Ceruden cannot pass ${JSON.stringify(value)} to node.exe on this Windows host: it contains ` +
        'a character cmd.exe or PowerShell would expand.'
    )
    this.name = 'CerudendWindowsCommandLineError'
  }
}

function windowsPath(value: string): string {
  return value.replace(/\//gu, '\\')
}

function quotedArgument(value: string): string {
  if (BARE_ARGUMENT.test(value)) {
    return value
  }
  // A trailing backslash would escape the closing quote for CommandLineToArgvW.
  if (value === '' || UNQUOTABLE.test(value) || value.endsWith('\\')) {
    throw new CerudendWindowsCommandLineError(value)
  }
  return `"${value}"`
}

function isStandaloneWindowsCerudendExecutable(program: string): boolean {
  const lower = program.toLowerCase()
  return lower === 'cerudend.exe' || lower.endsWith('\\cerudend.exe')
}

export function cerudendWindowsNodeCommandLine(
  executable: string,
  args: readonly string[]
): string {
  const program = windowsPath(executable)
  const standalone = isStandaloneWindowsCerudendExecutable(program)
  const argv = args.map(quotedArgument)
  if (!standalone && BARE_EXECUTABLE.test(program)) {
    return [program, ...argv].join(' ')
  }
  // The inner line is single-quoted PowerShell inside one double-quoted argument both shells keep.
  for (const value of [program, ...args]) {
    if (UNQUOTABLE.test(value)) {
      throw new CerudendWindowsCommandLineError(value)
    }
  }
  // Compiled standalone Bun binaries honor BUN_BE_BUN/BUN_OPTIONS; scrub both across cmd.exe & PowerShell.
  const scrubPrefix = standalone
    ? ['Remove-Item', 'Env:BUN_BE_BUN,Env:BUN_OPTIONS', '-ErrorAction', 'SilentlyContinue;']
    : []
  const inner = [...scrubPrefix, '&', ...[program, ...args].map(powerShellLiteral)].join(' ')
  return `powershell.exe -NoProfile -NonInteractive -Command "${inner}"`
}

export function cerudendRemoteBaseDir(host: RemoteHostPlatform, remoteHome: string): string {
  return joinRemotePath(host, remoteHome, RELAY_REMOTE_DIR)
}

export function cerudendWindowsBaseDir(host: RemoteHostPlatform, slotDir: string): string {
  return remoteDirname(slotDir, host)
}

export function cerudendWindowsPinnedNodePath(host: RemoteHostPlatform, baseDir: string): string {
  const target: NodeRuntimeTarget = host.arch === 'arm64' ? 'win32-arm64' : 'win32-x64'
  return joinRemotePath(
    host,
    baseDir,
    CERUDEND_RUNTIMES_DIRNAME,
    `${CERUDEND_NODE_RUNTIME_DIR_PREFIX}${pinnedNodeRuntimeAsset(target).executableSha256}`,
    CERUDEND_NODE_RUNTIME_WINDOWS_EXECUTABLE
  )
}

function cerudendWindowsHostScriptPath(host: RemoteHostPlatform, baseDir: string): string {
  return joinRemotePath(host, baseDir, CERUDEND_WINDOWS_HOST_SCRIPT_FILENAME)
}

export function cerudendWindowsHostOpCommand(
  host: RemoteHostPlatform,
  baseDir: string,
  op: CerudendWindowsHostOp,
  args: readonly string[]
): string {
  const fence = currentCerudendFence()
  return cerudendWindowsNodeCommandLine(cerudendWindowsPinnedNodePath(host, baseDir), [
    cerudendWindowsHostScriptPath(host, baseDir),
    ...(fence ? [CERUDEND_WINDOWS_FENCE_ARG, fence.lockDir, fence.token] : []),
    op,
    ...args
  ])
}

export function cerudendWindowsSlotOpCommand(
  host: RemoteHostPlatform,
  slotDir: string,
  op: CerudendWindowsHostOp,
  args: readonly string[]
): string {
  return cerudendWindowsHostOpCommand(host, cerudendWindowsBaseDir(host, slotDir), op, args)
}

export function cerudendWindowsHomeOpCommand(
  host: RemoteHostPlatform,
  remoteHome: string,
  op: CerudendWindowsHostOp,
  args: readonly string[]
): string {
  return cerudendWindowsHostOpCommand(host, cerudendRemoteBaseDir(host, remoteHome), op, args)
}

const stagedHostScripts = new WeakMap<CerudendHostTransport, Set<string>>()

/** Content-addressed scripts publish atomically so concurrent readers never see truncated code. */
export async function installCerudendWindowsHostScript(
  target: { conn: CerudendHostTransport; host: RemoteHostPlatform; signal?: AbortSignal },
  baseDir: string
): Promise<void> {
  const scriptPath = cerudendWindowsHostScriptPath(target.host, baseDir)
  const staged = stagedHostScripts.get(target.conn) ?? new Set<string>()
  stagedHostScripts.set(target.conn, staged)
  if (staged.has(scriptPath)) {
    return
  }
  // Run staged host-script ops rather than inline code.
  const runOp = async (
    script: string,
    op: CerudendWindowsHostOp,
    args: string[]
  ): Promise<boolean> => {
    const command = cerudendWindowsNodeCommandLine(
      cerudendWindowsPinnedNodePath(target.host, baseDir),
      [script, op, ...args]
    )
    const answer = await execCommand(target.conn, command, {
      wrapCommand: false,
      signal: target.signal
    }).catch((error: unknown) => {
      if (isUnconfirmedSshCommandTermination(error)) {
        throw error
      }
      return ''
    })
    return answer.trim().split(/\r?\n/u).at(-1) === CERUDEND_WINDOWS_HOST_SCRIPT_PRESENT
  }
  if (!(await runOp(scriptPath, 'script-present', []))) {
    const partial = `${scriptPath}.${randomUUID()}.partial`
    await target.conn.writeFile(partial, CERUDEND_WINDOWS_HOST_SCRIPT, {
      hostPlatform: target.host,
      signal: target.signal
    })
    if (!(await runOp(partial, 'script-install', [scriptPath]))) {
      throw new Error(`Could not stage the cerudend host script at ${scriptPath}.`)
    }
  }
  staged.add(scriptPath)
}

export function readCerudendWindowsEncodedAnswer(output: string, marker: string): string | null {
  const line = output
    .split(/\r?\n/u)
    .map((candidate) => candidate.trim())
    .findLast((candidate) => candidate === marker || candidate.startsWith(`${marker} `))
  if (line === undefined) {
    return null
  }
  const encoded = line.slice(marker.length).trim()
  if (!/^[A-Za-z0-9+/]*={0,2}$/u.test(encoded)) {
    return null
  }
  return Buffer.from(encoded, 'base64').toString('utf8')
}
