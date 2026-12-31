// Win32-OpenSSH kills session jobs; require native breakaway without WMI/PowerShell, then record PID plus creation time.
import {
  CERUDEND_WINDOWS_BREAKAWAY_CONTRACT,
  parseWindowsBreakawayLaunchReport,
  WINDOWS_BREAKAWAY_ENV_FLAG,
  WINDOWS_BREAKAWAY_LAUNCH_FLAG,
  WINDOWS_BREAKAWAY_PROCESS_FILE_FLAG,
  WINDOWS_BREAKAWAY_STDERR_FLAG,
  WINDOWS_BREAKAWAY_STDERR_KEEP_PREVIOUS_FLAG,
  WINDOWS_BREAKAWAY_STDOUT_FLAG
} from '../../../shared/remote-runtime/cerudend-lifecycle/windows-breakaway-launch'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  cerudendWindowsNodeCommandLine,
  cerudendWindowsSlotOpCommand,
  readCerudendWindowsEncodedAnswer
} from './cerudend-remote-windows-node'
import {
  CERUDEND_WINDOWS_ENTRY_MARKER,
  CERUDEND_WINDOWS_RUNTIME_MARKER
} from '../host-state/cerudend-windows-host-script'
import {
  CERUDEND_LOG_FILENAME,
  CERUDEND_READINESS_FILENAME,
  CERUDEND_WINDOWS_PROCESS_FILENAME
} from './cerudend-remote-host-support'
import { cerudendManagedLaunchEnv, type CerudendLaunchSpec } from './cerudend-remote-launch'
import { CERUDEND_WINDOWS_LAUNCH_REFUSED_CODE } from '../../cerudend/diagnostics/cerudend-host-unavailable'

export class CerudendWindowsLaunchRefusedError extends Error {
  readonly code = CERUDEND_WINDOWS_LAUNCH_REFUSED_CODE
  constructor(reason: string) {
    super(
      `The Windows host refused to start cerudend outside the SSH session (${reason}). cerudend needs ` +
        'a job that allows breakaway and a slot with the process-tree launcher; it never falls ' +
        'back to WMI.'
    )
    this.name = 'CerudendWindowsLaunchRefusedError'
  }
}

/** The launcher reported that it could not start cerudend. */
export class CerudendWindowsLaunchFailedError extends Error {
  constructor(detail: string) {
    super(`cerudend's Windows launcher did not start the candidate: ${detail}.`)
    this.name = 'CerudendWindowsLaunchFailedError'
  }
}

/** Resolve pinned slot runtime and remove stale instance-stop intent before launch. */
export function windowsCerudendLaunchRuntimeCommand(
  host: RemoteHostPlatform,
  slotDir: string
): string {
  return cerudendWindowsSlotOpCommand(host, slotDir, 'slot-runtime', [
    slotDir,
    'clear-stop-request'
  ])
}

export function readWindowsCerudendSlotRuntime(output: string): string {
  const runtime = readCerudendWindowsEncodedAnswer(output, CERUDEND_WINDOWS_RUNTIME_MARKER)
  if (!runtime) {
    throw new Error('The Windows host did not name the runtime this cerudend slot needs.')
  }
  return runtime
}

/** Older host scripts omit entry, implying the legacy single-file launcher. */
export function readWindowsCerudendSlotEntry(
  output: string,
  host: RemoteHostPlatform,
  slotDir: string
): string {
  return (
    readCerudendWindowsEncodedAnswer(output, CERUDEND_WINDOWS_ENTRY_MARKER) ??
    joinRemotePath(host, slotDir, 'cerudend.js')
  )
}

export function windowsCerudendLaunchCommand(
  host: RemoteHostPlatform,
  spec: CerudendLaunchSpec,
  slotRuntime: string,
  slotEntry = joinRemotePath(host, spec.remoteInstallDir, 'cerudend.js')
): string {
  const dir = spec.remoteInstallDir
  return cerudendWindowsNodeCommandLine(slotRuntime, [
    ...(slotEntry ? [slotEntry] : []),
    WINDOWS_BREAKAWAY_LAUNCH_FLAG,
    // CREATE_ALWAYS removes stale readiness before the launcher returns.
    WINDOWS_BREAKAWAY_STDOUT_FLAG,
    joinRemotePath(host, dir, CERUDEND_READINESS_FILENAME),
    WINDOWS_BREAKAWAY_STDERR_FLAG,
    joinRemotePath(host, dir, CERUDEND_LOG_FILENAME),
    // Preserve previous stderr for crash diagnosis across restart.
    WINDOWS_BREAKAWAY_STDERR_KEEP_PREVIOUS_FLAG,
    WINDOWS_BREAKAWAY_PROCESS_FILE_FLAG,
    joinRemotePath(host, dir, CERUDEND_WINDOWS_PROCESS_FILENAME),
    WINDOWS_BREAKAWAY_ENV_FLAG,
    `CERUDEN_VERSION=${spec.fullVersion}`,
    WINDOWS_BREAKAWAY_ENV_FLAG,
    `CERUDEN_USER_DATA=${spec.userDataDir}`,
    ...cerudendManagedLaunchEnv(spec).flatMap(([name, value]) => [
      WINDOWS_BREAKAWAY_ENV_FLAG,
      `${name}=${value}`
    ]),
    CERUDEND_WINDOWS_BREAKAWAY_CONTRACT.argsFlag,
    '--json',
    '--bind',
    spec.bindHost,
    '--port',
    String(spec.port)
  ])
}

export function hasWindowsCerudendLaunchReport(output: string): boolean {
  return parseWindowsBreakawayLaunchReport(CERUDEND_WINDOWS_BREAKAWAY_CONTRACT, output) !== null
}

/** Return launched PID or surface native-breakaway refusal/failure. */
export function readWindowsCerudendLaunchReport(output: string): number {
  const report = parseWindowsBreakawayLaunchReport(CERUDEND_WINDOWS_BREAKAWAY_CONTRACT, output)
  if (report?.method === 'breakaway') {
    return report.pid
  }
  if (report?.method === 'unavailable') {
    throw new CerudendWindowsLaunchRefusedError(
      report.step ? `${report.reason} at ${report.step}` : report.reason
    )
  }
  if (report?.method === 'failed') {
    throw new CerudendWindowsLaunchFailedError(
      `${report.reason}${report.step ? ` at ${report.step}` : ''} (code ${String(report.code ?? 0)})`
    )
  }
  throw new Error("cerudend's Windows launcher did not start the candidate: no launch report.")
}
