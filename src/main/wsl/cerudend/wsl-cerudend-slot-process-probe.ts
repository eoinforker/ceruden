/** Whether any process runs from an cerudend slot: its server, or a terminal daemon a candidate spawned there, which outlives the candidate's stop. */
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import { posixProcessArgsShellFunction } from '../../managed-server/install/cerudend-remote-host-support'
import { isCerudendInstallDirLive } from '../../managed-server/install/cerudend-remote-gc'
import {
  execCommand,
  isUnconfirmedSshCommandTermination
} from '../../ssh/remote-exec/remote-exec-command'
import { joinRemotePath, type RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import type { CerudendSlotOptions } from '../../managed-server/activation/cerudend-recovery-slot'

// Every shell running this probe carries it in argv, so the probe never counts itself.
const PROBE_MARKER = '__CERUDEN_SLOT_PROCESS_PROBE__'

/** Prints LIVE, DEAD or UNKNOWN; anything unreadable is UNKNOWN. */
export function wslCerudendSlotProcessProbeCommand(
  host: RemoteHostPlatform,
  slotDir: string,
  userDataDir: string
): string {
  const slot = quotePosixShell(`${slotDir.replace(/\/+$/u, '')}/`)
  const daemonDir = quotePosixShell(joinRemotePath(host, userDataDir, 'daemon'))
  const inSlot =
    'grep -F -e "$cerudend_slot" -e "$cerudend_real/" | ' +
    `grep -vF -- ${PROBE_MARKER} | grep -q .`
  return [
    `cerudend_slot=${slot}; cerudend_ddir=${daemonDir}; : ${PROBE_MARKER};`,
    // Node realpaths its entry, so a daemon behind a symlinked home names the resolved slot.
    'cerudend_real=$(cd "$cerudend_slot" 2>/dev/null && pwd -P) && [ -n "$cerudend_real" ] || { echo UNKNOWN; exit 0; };',
    posixProcessArgsShellFunction(),
    // A live daemon whose pid file names it must be identified, not skipped.
    'for cerudend_df in "$cerudend_ddir"/daemon-v*.pid; do [ -f "$cerudend_df" ] || continue;',
    'cerudend_dp=$(sed -n \'s/.*"pid":\\([0-9][0-9]*\\).*/\\1/p\' "$cerudend_df" | head -n 1);',
    '[ -n "$cerudend_dp" ] || continue; kill -0 "$cerudend_dp" 2>/dev/null || continue;',
    'cerudend_da=$(cerudend_args "$cerudend_dp") || { echo UNKNOWN; exit 0; };',
    `printf '%s\\n' "$cerudend_da" | ${inSlot} && { echo LIVE; exit 0; };`,
    'done;',
    // Capture first so the filters below never list themselves.
    'if cerudend_all=$(ps -ww -eo args= 2>/dev/null) && [ -n "$cerudend_all" ]; then :;',
    'elif [ -r /proc/self/cmdline ]; then',
    'cerudend_all=$(for cerudend_p in /proc/[0-9]*; do tr "\\000" " " < "$cerudend_p/cmdline" 2>/dev/null; echo; done);',
    'else echo UNKNOWN; exit 0; fi;',
    `if printf '%s\\n' "$cerudend_all" | ${inSlot}; then echo LIVE; else echo DEAD; fi`
  ].join(' ')
}

/** True unless both the server's pid file and a process scan prove nothing runs from the slot. */
export async function isWslCerudendSlotInUse(
  slot: CerudendSlotOptions,
  slotDir: string
): Promise<boolean> {
  if (await isCerudendInstallDirLive(slot, slotDir)) {
    return true
  }
  try {
    const answer = await execCommand(
      slot.conn,
      wslCerudendSlotProcessProbeCommand(slot.host, slotDir, slot.userDataDir),
      { wrapCommand: true, signal: slot.signal }
    )
    return answer.trim().split('\n').at(-1)?.trim() !== 'DEAD'
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    return true
  }
}
