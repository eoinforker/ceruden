/** macOS pins Local Network attribution at spawn: SSH-launched terminals can lose LAN access after sshd-session exits (#25934; Apple TN3179). Record the nearest session plus start time and matching slot PID; preserve earlier attribution while a live terminal daemon survives cerudend restarts. */
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import { CERUDEND_PID_FILENAME } from './cerudend-remote-host-support'

export const CERUDEND_LAUNCH_SSH_SESSION_FILENAME = '.cerudend-launch-ssh-session'

const LOCAL_NETWORK_PRIVACY_MAJOR = 15
// Bounds the ancestor walk; real chains are a few processes deep.
const MAX_ANCESTOR_DEPTH = 32

export function recordsCerudendLaunchSshSession(host: RemoteHostPlatform): boolean {
  return host.os === 'darwin'
}

/** Choose the nearest sshd ancestor, which exits with this session; a listener farther up would remain alive. */
export function cerudendSshSessionAncestorShellFunction(): string {
  return (
    'cerudend_ssh_session() { cerudend_sp=$1; cerudend_si=0; ' +
    `while [ "$cerudend_si" -lt ${MAX_ANCESTOR_DEPTH} ]; do ` +
    'case "$cerudend_sp" in "" | *[!0-9]* | 0 | 1) return 1;; esac; ' +
    'cerudend_sc=$(ps -o comm= -p "$cerudend_sp" 2>/dev/null) || return 1; ' +
    'case "${cerudend_sc##*/}" in sshd*) ' +
    'cerudend_ss=$(ps -o lstart= -p "$cerudend_sp" 2>/dev/null) || return 1; ' +
    // Why unquoted: normalizes lstart's padding so a later read compares equal.
    'echo "$cerudend_sp" $cerudend_ss; return 0;; esac; ' +
    'cerudend_sp=$(ps -o ppid= -p "$cerudend_sp" 2>/dev/null | tr -d " "); ' +
    'cerudend_si=$((cerudend_si + 1)); done; return 1; };'
  )
}

/** Capture before detach without failing launch. */
export function captureCerudendLaunchSshSessionCommand(): string {
  return (
    `${cerudendSshSessionAncestorShellFunction()} ` +
    'cerudend_session=$(cerudend_ssh_session "$$" 2>/dev/null) || cerudend_session=;'
  )
}

function recordPath(host: RemoteHostPlatform, userDataDir: string): string {
  return quotePosixShell(joinRemotePath(host, userDataDir, CERUDEND_LAUNCH_SSH_SESSION_FILENAME))
}

/** Return 0 for this root's live daemon, 1 for absence, 2 for unreadable argv; PID files alone may name recycled processes. */
function liveDaemonShellFunction(host: RemoteHostPlatform, userDataDir: string): string {
  const daemonDir = quotePosixShell(joinRemotePath(host, userDataDir, 'daemon'))
  return (
    `cerudend_daemon_live() { cerudend_ddir=${daemonDir}; for cerudend_df in "$cerudend_ddir"/daemon-v*.pid; do ` +
    '[ -f "$cerudend_df" ] || continue; ' +
    'cerudend_dp=$(sed -n \'s/.*"pid":\\([0-9][0-9]*\\).*/\\1/p\' "$cerudend_df" | head -n 1); ' +
    '[ -n "$cerudend_dp" ] || continue; ' +
    'kill -0 "$cerudend_dp" 2>/dev/null || continue; ' +
    'cerudend_da=$(ps -o args= -p "$cerudend_dp" 2>/dev/null); [ -n "$cerudend_da" ] || return 2; ' +
    'case "$cerudend_da" in *daemon-entry*"$cerudend_ddir"* | *"$cerudend_ddir"*daemon-entry*) return 0;; esac; ' +
    'done; return 1; };'
  )
}

/** After recording $!, preserve the live daemon's earlier session; otherwise record this launch's session. */
export function writeCerudendLaunchSshSessionCommand(
  host: RemoteHostPlatform,
  userDataDir: string
): string {
  const file = recordPath(host, userDataDir)
  return (
    // First-deploy detach may run before cerudend creates its data root.
    `{ cerudend_bg=$!; ( umask 077; mkdir -p ${quotePosixShell(userDataDir)} ); ` +
    `${liveDaemonShellFunction(host, userDataDir)} ` +
    'cerudend_daemon_live; cerudend_dl=$?; ' +
    'if [ "$cerudend_dl" = 0 ]; then ' +
    `cerudend_prev=$(cat ${file}); rm -f ${file}; set -- $cerudend_prev; ` +
    `[ "$#" -lt 3 ] || { shift; ( umask 077; echo "$cerudend_bg" "$@" > ${file} ); }; ` +
    // Unreadable daemon identity leaves attribution unknown, never assigned to this launch.
    `elif [ "$cerudend_dl" = 2 ]; then rm -f ${file}; ` +
    `else rm -f ${file}; [ -z "$cerudend_session" ] || ` +
    `( umask 077; echo "$cerudend_bg" $cerudend_session > ${file} ); fi; :; } 2>/dev/null`
  )
}

export function cerudendLaunchSshSessionProbeCommand(
  host: RemoteHostPlatform,
  remoteInstallDir: string,
  userDataDir: string
): string {
  const file = recordPath(host, userDataDir)
  const pidFile = quotePosixShell(joinRemotePath(host, remoteInstallDir, CERUDEND_PID_FILENAME))
  return [
    'cerudend_mac=$(sw_vers -productVersion 2>/dev/null) || { echo NOT_APPLICABLE; exit 0; };',
    'cerudend_major=${cerudend_mac%%.*};',
    'case "$cerudend_major" in "" | *[!0-9]*) echo UNVERIFIABLE; exit 0;; esac;',
    `[ "$cerudend_major" -ge ${LOCAL_NETWORK_PRIVACY_MAJOR} ] || { echo NOT_APPLICABLE; exit 0; };`,
    `cerudend_rec=$(cat ${file} 2>/dev/null) || { echo NOT_RECORDED; exit 0; };`,
    `cerudend_pid=$(cat ${pidFile} 2>/dev/null);`,
    'set -- $cerudend_rec;',
    'case "$1:$2" in *[!0-9:]* | :* | *:) echo NOT_RECORDED; exit 0;; esac;',
    '[ "$1" = "$cerudend_pid" ] || { echo NOT_RECORDED; exit 0; };',
    'cerudend_sshd=$2; shift 2; cerudend_want=$*;',
    // A ps that can't list this shell can't prove another process absent.
    'ps -o pid= -p "$$" >/dev/null 2>&1 || { echo UNVERIFIABLE; exit 0; };',
    'cerudend_now=$(ps -o lstart= -p "$cerudend_sshd" 2>/dev/null); cerudend_now=$(echo $cerudend_now);',
    // A reused PID with another start time is a different process: the session is gone.
    'if [ -z "$cerudend_now" ] || [ "$cerudend_now" != "$cerudend_want" ]; then echo EXITED; else echo LIVE; fi'
  ].join(' ')
}

/** `not-recorded` covers older launches and clients: the condition is unknown, never assumed. */
export type CerudendLaunchSshSession =
  | 'live'
  | 'exited'
  | 'unverifiable'
  | 'not-recorded'
  | 'not-applicable'

export function parseCerudendLaunchSshSession(output: string): CerudendLaunchSshSession {
  switch (output.trim().split('\n').pop()?.trim() ?? '') {
    case 'LIVE':
      return 'live'
    case 'EXITED':
      return 'exited'
    case 'NOT_RECORDED':
      return 'not-recorded'
    case 'NOT_APPLICABLE':
      return 'not-applicable'
    default:
      return 'unverifiable'
  }
}
