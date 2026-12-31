// Wait on-host in one bounded exec; repeated SSH polling spawned process bursts and triggered Windows EDR.
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import {
  isWindowsRemoteHost,
  joinRemotePath,
  type RemoteHostPlatform
} from '../../ssh/remote-host/ssh-remote-platform'
import {
  CERUDEND_PID_FILENAME,
  CERUDEND_PID_MACHINE_FILENAME,
  CERUDEND_READINESS_FILENAME,
  CERUDEND_READINESS_MAX_BYTES,
  CERUDEND_LAUNCH_MACHINE_COMMAND,
  POSIX_NO_SUCH_PROCESS_CASE
} from './cerudend-remote-host-support'
import {
  parseCerudendReadinessOutput,
  readCerudendReadinessCommand,
  type CerudendReadinessParse
} from './cerudend-remote-launch'
import {
  cerudendWindowsSlotOpCommand,
  readCerudendWindowsEncodedAnswer
} from './cerudend-remote-windows-node'
import { CERUDEND_WINDOWS_READINESS_MARKER } from '../host-state/cerudend-windows-host-script'

// Stay below the 30-second exec timeout so waits can answer before channel expiry.
export const CERUDEND_READINESS_WAIT_MAX_SECONDS = 20

const CERUDEND_LAUNCH_EXITED_MARKER = 'CERUDEND_LAUNCH_EXITED'

function posixReadinessWaitCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string,
  waitSeconds: number
): string {
  const file = quotePosixShell(joinRemotePath(host, remoteInstallDir, CERUDEND_READINESS_FILENAME))
  const read = `head -c ${CERUDEND_READINESS_MAX_BYTES + 1} ${file} 2>/dev/null`
  const pidFile = quotePosixShell(joinRemotePath(host, remoteInstallDir, CERUDEND_PID_FILENAME))
  const pidMachine = quotePosixShell(
    joinRemotePath(host, remoteInstallDir, CERUDEND_PID_MACHINE_FILENAME)
  )
  return [
    // Fail early only on proven exit from the launching machine; shared homes and unverified PIDs must keep waiting.
    `cerudend_launch_here() { cerudend_recorded=$(cat ${pidMachine} 2>/dev/null) && [ -n "$cerudend_recorded" ] && [ "$cerudend_recorded" = "$(${CERUDEND_LAUNCH_MACHINE_COMMAND} 2>/dev/null)" ]; };`,
    `cerudend_launch_exited() { cerudend_launch_here || return 1; pid=$(cat ${pidFile} 2>/dev/null); case "$pid" in "" | *[!0-9]*) return 1;; esac;`,
    `probe_error=$(LC_ALL=C kill -0 "$pid" 2>&1) || { case "$probe_error" in ${POSIX_NO_SUCH_PROCESS_CASE}) return 0;; esac; return 1; };`,
    // A zombie has exited too. /proc first (minimal distros ship no ps, #65477); ps on macOS. State follows the last ") ".
    'if cerudend_launch_stat=$(cat "/proc/$pid/stat" 2>/dev/null); then cerudend_launch_stat=${cerudend_launch_stat##*") "};',
    'else cerudend_launch_stat=$(ps -o stat= -p "$pid" 2>/dev/null) || cerudend_launch_stat=; fi;',
    'case "$cerudend_launch_stat" in Z*) return 0;; esac; return 1; };',
    // Probe fractional sleep once; POSIX hosts may support only integer seconds.
    'if sleep 0.05 2>/dev/null; then cerudend_readiness_wait_step=0.05; cerudend_readiness_full_every=5;',
    'else cerudend_readiness_wait_step=1; cerudend_readiness_full_every=1; fi;',
    // Bound elapsed time, not iterations: slow filesystem reads otherwise overrun the client exec deadline.
    `cerudend_readiness_wait_end=$(($(date +%s) + ${waitSeconds})); cerudend_readiness_polls=0;`,
    // Between full checks (every 0.25 s) only a builtin test watches for the file, so polling spawns nothing.
    `while :; do if [ -s ${file} ] || [ $((cerudend_readiness_polls % cerudend_readiness_full_every)) -eq 0 ]; then`,
    '[ "$(date +%s)" -lt "$cerudend_readiness_wait_end" ] || break;',
    `[ "$(${read} | wc -l)" -gt 0 ] && break;`,
    `[ "$(${read} | wc -c)" -gt ${CERUDEND_READINESS_MAX_BYTES} ] && break;`,
    `cerudend_launch_exited && { echo ${CERUDEND_LAUNCH_EXITED_MARKER}; break; };`,
    'fi; cerudend_readiness_polls=$((cerudend_readiness_polls + 1)); sleep "$cerudend_readiness_wait_step"; done;',
    `${read} || true`
  ].join(' ')
}

export function cerudendReadinessWaitCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string,
  waitSeconds: number
): string {
  const seconds = Math.max(0, Math.min(CERUDEND_READINESS_WAIT_MAX_SECONDS, Math.ceil(waitSeconds)))
  if (!isWindowsRemoteHost(host)) {
    return posixReadinessWaitCommand(host, remoteInstallDir, seconds)
  }
  return cerudendWindowsSlotOpCommand(host, remoteInstallDir, 'readiness-wait', [
    joinRemotePath(host, remoteInstallDir, CERUDEND_READINESS_FILENAME),
    String(CERUDEND_READINESS_MAX_BYTES),
    String(seconds)
  ])
}

export function parseCerudendReadinessWaitOutput(
  host: RemoteHostPlatform,
  output: string
): CerudendReadinessParse {
  return parseCerudendReadinessOutput(
    isWindowsRemoteHost(host)
      ? (readCerudendWindowsEncodedAnswer(output, CERUDEND_WINDOWS_READINESS_MARKER) ?? '')
      : withoutLaunchExitedMarker(output)
  )
}

export function cerudendLaunchExitedDuringWait(host: RemoteHostPlatform, output: string): boolean {
  return !isWindowsRemoteHost(host) && output.startsWith(`${CERUDEND_LAUNCH_EXITED_MARKER}\n`)
}

function withoutLaunchExitedMarker(output: string): string {
  return output.startsWith(`${CERUDEND_LAUNCH_EXITED_MARKER}\n`)
    ? output.slice(CERUDEND_LAUNCH_EXITED_MARKER.length + 1)
    : output
}

export function readCerudendReadinessNowCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string
): string {
  // Windows host wait with zero delay substitutes for the unavailable head command.
  return isWindowsRemoteHost(host)
    ? cerudendReadinessWaitCommand(host, remoteInstallDir, 0)
    : readCerudendReadinessCommand(host, remoteInstallDir)
}
