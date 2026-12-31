import { randomUUID } from 'node:crypto'
import { CERUDEND_NODE_RUNTIME_IDENTITY } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-node-runtime-identity'
import { CERUDEND_NODE_RUNTIME_MARKER_FILENAME } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import { CERUDEND_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-standalone-executable'
import {
  CERUDEND_PROFILE_PREFLIGHT_FLAG,
  CERUDEND_PROFILE_PREFLIGHT_TIMEOUT_MS,
  CERUDEND_RECORD_STARTUP_QUALIFICATION_ENV,
  parseCerudendProfilePreflight,
  type CerudendPreflightRuntimeIdentity,
  type CerudendProfilePreflightResponse
} from '../../../shared/remote-runtime/cerudend-distribution/cerudend-profile-preflight'
import { assertPosixCerudendHost } from './cerudend-remote-host-support'
import {
  cerudendWindowsNodeCommandLine,
  cerudendWindowsSlotOpCommand,
  readCerudendWindowsEncodedAnswer
} from './cerudend-remote-windows-node'
import { readWindowsCerudendSlotEntry } from './cerudend-remote-launch-windows'
import { CERUDEND_WINDOWS_RUNTIME_MARKER } from '../host-state/cerudend-windows-host-script'
import {
  cerudendNodeSlotRuntimeCommand,
  selectCerudendSlotEntryCommand
} from './cerudend-remote-runtime'
import { execCommand, isSshCommandExitError } from '../../ssh/remote-exec/remote-exec-command'
import { SYSTEM_SSH_TRANSPORT_EXIT_CODE } from '../../ssh/system-transport/system-ssh-operation-lifecycle'
import { errorMessage } from '../../../shared/errors/error-message'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import type { CerudendHostTransport } from './cerudend-host-transport'

/** The preflight timed out or lost its channel before the host answered, so it proves nothing about the host. */
export class CerudendPreflightUnansweredError extends Error {
  constructor(cause: unknown) {
    super(errorMessage(cause), { cause })
    this.name = 'CerudendPreflightUnansweredError'
  }
}

export function cerudendProfilePreflightCommand(
  host: RemoteHostPlatform,
  directory: string,
  nonce: string,
  probeDaemonsUnder?: string,
  recordStartupQualification = false
): string {
  assertPosixCerudendHost(host)
  const standalone = quotePosixShell(
    joinRemotePath(host, directory, CERUDEND_STANDALONE_POSIX_EXECUTABLE)
  )
  // New candidates use either a standalone binary or pinned Node; host Node fallback could mask an incomplete slot.
  const marker = quotePosixShell(
    joinRemotePath(host, directory, CERUDEND_NODE_RUNTIME_MARKER_FILENAME)
  )
  const launch = [
    'CERUDEN_BACKGROUND_LAUNCH=1',
    ...(recordStartupQualification ? [`${CERUDEND_RECORD_STARTUP_QUALIFICATION_ENV}=1`] : []),
    '"$cerudend_runtime"',
    '${cerudend_entry:+"$cerudend_entry"}',
    CERUDEND_PROFILE_PREFLIGHT_FLAG,
    quotePosixShell(nonce),
    ...(probeDaemonsUnder === undefined ? [] : [quotePosixShell(probeDaemonsUnder)])
  ].join(' ')
  return (
    `if [ -x ${standalone} ]; then cerudend_runtime=${standalone}; cerudend_entry=; ` +
    `elif [ -e ${marker} ]; then ${cerudendNodeSlotRuntimeCommand(host, directory)}${selectCerudendSlotEntryCommand(host, directory)}; ` +
    `else exit 78; fi; unset BUN_BE_BUN BUN_OPTIONS; ${launch}`
  )
}

/** Qualify the candidate; given the served data root, it also names the daemon generations alive there. */
export async function preflightInstalledCerudend(options: {
  conn: CerudendHostTransport
  host: RemoteHostPlatform
  remoteInstallDir: string
  probeDaemonsUnder?: string
  /** POSIX only: the candidate records its startup qualification once its full check passes. */
  recordStartupQualification?: boolean
  fullVersion: string
  /** Override for cross-version updates whose bundled Node differs from the running build's pin. */
  expectedRuntimeIdentity?: CerudendPreflightRuntimeIdentity
  signal?: AbortSignal
}): Promise<CerudendProfilePreflightResponse> {
  const nonce = randomUUID()
  const command = isWindowsRemoteHost(options.host)
    ? await windowsCerudendProfilePreflightCommand(options, nonce)
    : cerudendProfilePreflightCommand(
        options.host,
        options.remoteInstallDir,
        nonce,
        options.probeDaemonsUnder,
        options.recordStartupQualification
      )
  const output = await execPreflightCommand(options.conn, command, {
    signal: options.signal,
    timeoutMs: CERUDEND_PROFILE_PREFLIGHT_TIMEOUT_MS,
    wrapCommand: !isWindowsRemoteHost(options.host)
  })
  return parseCerudendProfilePreflight(
    output,
    nonce,
    options.expectedRuntimeIdentity ?? [
      CERUDEND_NODE_RUNTIME_IDENTITY,
      { runtime: 'bun', runtimeVersion: '*' }
    ],
    options.fullVersion
  )
}

async function execPreflightCommand(
  conn: CerudendHostTransport,
  command: string,
  options: NonNullable<Parameters<typeof execCommand>[2]>
): Promise<string> {
  const systemSsh = conn.usesSystemSshTransport?.() === true
  try {
    return await execCommand(conn, command, options)
  } catch (error) {
    // Only the remote command's own exit is the host's answer; OpenSSH exits 255 for itself.
    const hostExited =
      isSshCommandExitError(error) &&
      !(systemSsh && error.exitCode === SYSTEM_SSH_TRANSPORT_EXIT_CODE)
    if (hostExited || options.signal?.aborted) {
      throw error
    }
    throw new CerudendPreflightUnansweredError(error)
  }
}

// Windows uses plain argv; cerudend opens no window and needs no background-launch environment.
async function windowsCerudendProfilePreflightCommand(
  options: {
    conn: CerudendHostTransport
    host: RemoteHostPlatform
    remoteInstallDir: string
    probeDaemonsUnder?: string
    signal?: AbortSignal
  },
  nonce: string
): Promise<string> {
  const { host, remoteInstallDir } = options
  const slotAnswer = await execPreflightCommand(
    options.conn,
    cerudendWindowsSlotOpCommand(host, remoteInstallDir, 'slot-runtime', [remoteInstallDir]),
    { signal: options.signal, wrapCommand: false }
  )
  const runtime = readCerudendWindowsEncodedAnswer(slotAnswer, CERUDEND_WINDOWS_RUNTIME_MARKER)
  if (!runtime) {
    throw new Error('The Windows host did not name the runtime this cerudend slot needs.')
  }
  const slotEntry = readWindowsCerudendSlotEntry(slotAnswer, host, remoteInstallDir)
  return cerudendWindowsNodeCommandLine(runtime, [
    ...(slotEntry ? [slotEntry] : []),
    CERUDEND_PROFILE_PREFLIGHT_FLAG,
    nonce,
    ...(options.probeDaemonsUnder === undefined ? [] : [options.probeDaemonsUnder])
  ])
}
