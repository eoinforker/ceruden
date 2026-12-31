// Preferred ports may belong to other runtimes; tunnel to the active slot's published bound port.
import {
  getRuntimeSshAccess,
  type KnownRuntimeEnvironment
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { PRIMARY_RUNTIME_METADATA_FILE } from '../../../shared/remote-runtime/bootstrap/runtime-bootstrap'
import {
  CERUDEND_LAUNCHER_FILENAME,
  CERUDEND_SERVER_ENTRY_FILENAME
} from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import { CERUDEND_STANDALONE_POSIX_EXECUTABLE } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-standalone-executable'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { CERUDEND_LOCK_FILE_NAME } from '../../cerudend/instance-lock/cerudend-instance-lock'
import { isWindowsRemoteHost, joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import type { ServeReadiness } from '../../server/serve-readiness'
import { managedCerudendInstallDir } from './cerudend-managed-runtime-context'
import {
  resolveCerudendRemoteContext,
  type CerudendRemoteContext
} from '../install/cerudend-remote-context'
import {
  posixProcessAliveShellFunction,
  posixProcessArgsShellFunction
} from '../install/cerudend-remote-host-support'
import { posixSlotServerArgsMatchShellFunction } from '../install/cerudend-remote-pid-marker'
import { selectCerudendSlotRuntimeCommand } from '../install/cerudend-remote-runtime'
import {
  parseCerudendReadinessWaitOutput,
  readCerudendReadinessNowCommand
} from '../install/cerudend-remote-readiness-wait'
import {
  execCerudendRemote,
  type CerudendRemoteExecTarget
} from '../install/cerudend-remote-runtime-control'
import { refreshManagedCerudendSshAuthSock } from '../install/cerudend-ssh-auth-sock'
import {
  CERUDEND_RUNTIME_METADATA_MAX_BYTES,
  parseEndpointPort,
  parseCerudendRuntimeMetadataEndpoint,
  posixMetadataIncarnationCheckShell
} from '../install/cerudend-runtime-metadata-parse'
import type { CerudendHostTarget, CerudendHostTransport } from '../install/cerudend-host-transport'
import { parsePairingCode } from '../../../shared/remote-runtime/pairing/pairing'

export type CerudendTunnelPortInput = {
  environment: KnownRuntimeEnvironment
  target: SshTarget
  connection: CerudendHostTransport
}

export function cerudendBoundPort(readiness: Pick<ServeReadiness, 'boundEndpoint'>): number | null {
  return parseEndpointPort(readiness.boundEndpoint)
}

async function readLiveRuntimeMetadataPort(
  context: CerudendRemoteContext,
  remoteInstallDir: string
): Promise<number | null> {
  if (isWindowsRemoteHost(context.host)) {
    return null
  }
  const metadataPath = quotePosixShell(
    joinRemotePath(context.host, context.userDataDir, PRIMARY_RUNTIME_METADATA_FILE)
  )
  const launcher = quotePosixShell(
    joinRemotePath(context.host, remoteInstallDir, CERUDEND_LAUNCHER_FILENAME)
  )
  const server = quotePosixShell(
    joinRemotePath(context.host, remoteInstallDir, CERUDEND_SERVER_ENTRY_FILENAME)
  )
  const standalone = quotePosixShell(
    joinRemotePath(context.host, remoteInstallDir, CERUDEND_STANDALONE_POSIX_EXECUTABLE)
  )
  const lockPath = quotePosixShell(
    joinRemotePath(context.host, context.userDataDir, CERUDEND_LOCK_FILE_NAME)
  )
  const statStampExpr =
    context.host.os === 'darwin'
      ? `stat -f "%m:%i" ${metadataPath} 2>/dev/null`
      : `stat -c "%Y:%i" ${metadataPath} 2>/dev/null`
  const incarnationCheck = posixMetadataIncarnationCheckShell(
    context.host,
    '"$cerudend_mpid"',
    lockPath
  )
  // Read, validate incarnation, and emit the exact same metadata snapshot in one command so a concurrent rewrite cannot split port and PID checks.
  const probe = [
    `[ -r ${metadataPath} ] || exit 0;`,
    `cerudend_st1=$(${statStampExpr}); [ -n "$cerudend_st1" ] || exit 0;`,
    `cerudend_raw=$(head -c ${CERUDEND_RUNTIME_METADATA_MAX_BYTES + 1} ${metadataPath} 2>/dev/null) || exit 0;`,
    `cerudend_st2=$(${statStampExpr}); [ "$cerudend_st1" = "$cerudend_st2" ] || exit 0;`,
    'cerudend_mm=${cerudend_st1%%:*};',
    'cerudend_mpid=$(printf "%s\\n" "$cerudend_raw" | sed -n \'s/.*"pid"[[:space:]]*:[[:space:]]*\\([1-9][0-9]*\\).*/\\1/p\' | head -n 1);',
    'case "$cerudend_mpid" in "" | 0* | *[!0-9]* | ??????????*) exit 0 ;; esac;',
    posixProcessAliveShellFunction(),
    posixProcessArgsShellFunction(),
    `cerudend_runtime=$( { ${selectCerudendSlotRuntimeCommand(context.host, remoteInstallDir, '')}; } >/dev/null 2>&1 && printf "%s" "$cerudend_runtime" ) || cerudend_runtime=;`,
    `cerudend_launcher=${launcher}; cerudend_server=${server}; cerudend_standalone=${standalone};`,
    posixSlotServerArgsMatchShellFunction(),
    'cerudend_alive "$cerudend_mpid" || exit 0;',
    'cerudend_ma=$(cerudend_args "$cerudend_mpid") && cerudend_matches_args "$cerudend_ma" || exit 0;',
    incarnationCheck,
    'printf "%s\\n%s\\n" "$cerudend_mpid" "$cerudend_raw"'
  ].join(' ')
  const output = await execCerudendRemote({ conn: context.connection, host: context.host }, probe)
  const newline = output.indexOf('\n')
  if (newline === -1) {
    return null
  }
  const validatedPid = Number(output.slice(0, newline).trim())
  const candidate = parseCerudendRuntimeMetadataEndpoint(output.slice(newline + 1))
  return candidate && candidate.pid === validatedPid ? candidate.port : null
}

async function readManagedCerudendSlotReadiness(
  target: CerudendRemoteExecTarget & { remoteInstallDir: string }
): Promise<ServeReadiness | null> {
  const parsed = parseCerudendReadinessWaitOutput(
    target.host,
    await execCerudendRemote(
      target,
      readCerudendReadinessNowCommand(target.host, target.remoteInstallDir)
    )
  )
  return parsed.state === 'ready' ? parsed.readiness : null
}

export async function readActiveManagedCerudendReadiness(input: {
  target: CerudendHostTarget
  connection: CerudendHostTransport
}): Promise<ServeReadiness | null> {
  const context = await resolveCerudendRemoteContext(input.target, input.connection)
  const active = context.activationRecord.active
  if (!active) {
    return null
  }
  return readManagedCerudendSlotReadiness({
    conn: context.connection,
    host: context.host,
    remoteHome: context.remoteHome,
    remoteInstallDir: managedCerudendInstallDir(context, active)
  })
}

async function readActiveSlotBoundPort(
  input: CerudendTunnelPortInput,
  options?: { refreshSshAuthSock?: boolean }
): Promise<number | null> {
  if (!input.environment.cerudendDeployment) {
    return null
  }
  const context = await resolveCerudendRemoteContext(input.target, input.connection)
  if (options?.refreshSshAuthSock) {
    await refreshManagedCerudendSshAuthSock(context)
  }
  const active = context.activationRecord.active
  if (!active) {
    return null
  }
  const remoteInstallDir = managedCerudendInstallDir(context, active)
  // Prefer the active slot's live runtime metadata so a restarted server or stale readiness never pins an obsolete port.
  try {
    const livePort = await readLiveRuntimeMetadataPort(context, remoteInstallDir)
    if (livePort !== null) {
      return livePort
    }
  } catch {
    // Fall back to the slot readiness file when live metadata probing fails.
  }
  const readiness = await readManagedCerudendSlotReadiness({
    conn: context.connection,
    host: context.host,
    remoteHome: context.remoteHome,
    remoteInstallDir
  })
  return readiness ? cerudendBoundPort(readiness) : null
}

export async function resolveManagedCerudendTunnelPort(
  input: CerudendTunnelPortInput
): Promise<number> {
  const access = getRuntimeSshAccess(input.environment)
  if (!access) {
    throw new Error('Managed cerudend environment is missing its SSH tunnel dependency.')
  }
  try {
    return (await readActiveSlotBoundPort(input, { refreshSshAuthSock: true })) ?? access.remotePort
  } catch (error) {
    // Post-forward identity validation still detects a wrong server when falling back.
    console.warn(
      '[ssh] Could not read the managed Ceruden server port; trying the preferred one:',
      error
    )
    return access.remotePort
  }
}

/** Missing or unreadable published ports never justify moving an existing tunnel. */
export async function readManagedCerudendPublishedPort(
  input: CerudendTunnelPortInput
): Promise<number | null> {
  try {
    return await readActiveSlotBoundPort(input)
  } catch {
    return null
  }
}

/** The server key the active slot offers to new pairings; null when unpublished or unreadable. */
export async function readManagedCerudendPublishedKey(
  input: CerudendTunnelPortInput
): Promise<string | null> {
  if (!input.environment.cerudendDeployment) {
    return null
  }
  try {
    const readiness = await readActiveManagedCerudendReadiness(input)
    return readiness?.pairing.available
      ? (parsePairingCode(readiness.pairing.url)?.publicKeyB64 ?? null)
      : null
  } catch {
    return null
  }
}
