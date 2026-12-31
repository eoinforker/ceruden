/**
 * WSL reads an active slot's liveness, readiness and pid in one guest command; SSH keeps
 * `probeActiveCerudendReadiness`'s separate reads. The answers are judged exactly as those are.
 */
import type { CerudendHostTarget } from '../../managed-server/install/cerudend-host-transport'
import type { CerudendRemoteContext } from '../../managed-server/install/cerudend-remote-context'
import { cerudendLivenessProbeCommand } from '../../managed-server/install/cerudend-remote-launch'
import { readCerudendReadinessNowCommand } from '../../managed-server/install/cerudend-remote-readiness-wait'
import { execCerudendRemote } from '../../managed-server/install/cerudend-remote-runtime-control'
import { CERUDEND_PID_FILENAME } from '../../managed-server/install/cerudend-remote-host-support'
import { managedCerudendInstallDir } from '../../managed-server/lifecycle/cerudend-managed-runtime-context'
import {
  activeCerudendReadinessFromOutput,
  assertActiveCerudendLive,
  CerudendActiveReadinessError
} from '../../managed-server/activation/cerudend-active-readiness'
import { computeLocalCerudendBuildHash } from '../../managed-server/install/cerudend-local-build-hash'
import type { ServeReadiness } from '../../server/serve-readiness'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { CERUDEND_WSL_HOST_ENV } from '../../../shared/remote-runtime/serve-supervisor/cerudend-server-launch-env'
import { execCommand } from '../../ssh/remote-exec/remote-exec-command'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'

const SECTION_END = '__CERUDEN_WSL_ACTIVE_PROBE_END__'
const WSL_HOST_LAUNCH = '__CERUDEN_WSL_HOST_LAUNCH__'
const OTHER_LAUNCH = '__CERUDEN_OTHER_LAUNCH__'

/**
 * How the serving cerudend was started: by a WSL host (it carries the marker), some other way
 * (usually an SSH host pointed at the distro, #43632), or unknown when its environment is unreadable.
 */
export type WslCerudendLaunchMode = 'wsl-host' | 'other' | 'unknown'

type WslContext = CerudendRemoteContext<CerudendHostTarget>

function pidFile(context: WslContext, fullVersion: string): string {
  return quotePosixShell(
    joinRemotePath(
      context.host,
      managedCerudendInstallDir(context, fullVersion),
      CERUDEND_PID_FILENAME
    )
  )
}

function pidCommand(context: WslContext, fullVersion: string): string {
  return `cat ${pidFile(context, fullVersion)} 2>/dev/null || true`
}

/**
 * The readiness file says nothing of the launch, so read the process's own environment. An
 * unreadable or empty one (another user's process, a kernel thread) prints nothing: unknown.
 */
function launchModeCommand(context: WslContext, fullVersion: string): string {
  return (
    `cerudend_lp=$(cat ${pidFile(context, fullVersion)} 2>/dev/null); case "$cerudend_lp" in "" | *[!0-9]*) ;; ` +
    `*) cerudend_le=$(tr '\\0' '\\n' 2>/dev/null < "/proc/$cerudend_lp/environ"); ` +
    `if [ -n "$cerudend_le" ]; then if printf '%s\\n' "$cerudend_le" | ` +
    `grep -qx ${quotePosixShell(`${CERUDEND_WSL_HOST_ENV}=1`)}; then echo ${WSL_HOST_LAUNCH}; ` +
    `else echo ${OTHER_LAUNCH}; fi; fi;; esac`
  )
}

function parseLaunchMode(output: string): WslCerudendLaunchMode {
  // A pid file without its newline runs the pid and the answer together.
  return output.includes(WSL_HOST_LAUNCH)
    ? 'wsl-host'
    : output.includes(OTHER_LAUNCH)
      ? 'other'
      : 'unknown'
}

function parsePid(output: string): number | null {
  const pid = Number.parseInt(output, 10)
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null
}

export async function readWslCerudendPid(
  context: WslContext,
  fullVersion: string,
  signal?: AbortSignal
): Promise<number | null> {
  return parsePid(
    await execCommand(context.connection, pidCommand(context, fullVersion), { signal })
  )
}

/** Each section ends with a marker on its own line; the newline before it is the probe's own. */
export function wslCerudendActiveProbeCommand(context: WslContext, fullVersion: string): string {
  const installDir = managedCerudendInstallDir(context, fullVersion)
  const end = `printf '\\n%s\\n' ${SECTION_END}`
  return [
    cerudendLivenessProbeCommand(context.host, installDir),
    end,
    readCerudendReadinessNowCommand(context.host, installDir),
    end,
    pidCommand(context, fullVersion),
    // Same section as the pid: parsePid reads only its first number.
    launchModeCommand(context, fullVersion)
  ].join('\n')
}

export async function probeWslActiveCerudend(
  context: WslContext,
  localCerudendDir: string,
  fullVersion: string,
  signal?: AbortSignal
): Promise<{ readiness: ServeReadiness; pid: number | null; launch: WslCerudendLaunchMode }> {
  const output = await execCerudendRemote(
    { conn: context.connection, host: context.host, signal },
    wslCerudendActiveProbeCommand(context, fullVersion)
  )
  const sections = output.split(`\n${SECTION_END}\n`)
  if (sections.length !== 3) {
    throw new CerudendActiveReadinessError(
      'unverifiable',
      `cerudend ${fullVersion} process state is unverifiable.`
    )
  }
  const [liveness = '', readiness = '', pid = ''] = sections
  const expectation = { buildHash: computeLocalCerudendBuildHash(localCerudendDir), fullVersion }
  assertActiveCerudendLive(liveness, expectation)
  return {
    readiness: activeCerudendReadinessFromOutput(context.host, readiness, expectation),
    pid: parsePid(pid),
    launch: parseLaunchMode(pid)
  }
}
