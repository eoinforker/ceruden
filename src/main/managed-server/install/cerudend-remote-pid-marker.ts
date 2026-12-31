import { CERUDEND_BUN_RUNTIME_FILENAME } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import { PRIMARY_RUNTIME_METADATA_FILE } from '../../../shared/remote-runtime/bootstrap/runtime-bootstrap'
import { E2EE_KEYPAIR_FILENAME } from '../../../shared/remote-runtime/host-store/runtime-e2ee-keypair-file'
import { quotePosixShell } from '../../../shared/shell/launch/shell-argument-quoting'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import { CERUDEND_LOCK_FILE_NAME } from '../../cerudend/instance-lock/cerudend-instance-lock'
import { HOST_INSTALLATION_FILENAME } from '../../runtime/hosts/platform-probe/host-descriptor'
import { DEVICE_REGISTRY_FILENAME } from '../../runtime/rpc/server/pairing/mobile-pairing-files'
import {
  CERUDEND_LAUNCH_MACHINE_COMMAND,
  CERUDEND_PID_FILENAME,
  CERUDEND_PID_MACHINE_FILENAME,
  CERUDEND_READINESS_MAX_BYTES,
  POSIX_NO_SUCH_PROCESS_CASE,
  posixProcessAliveShellFunction,
  posixProcessArgsShellFunction
} from './cerudend-remote-host-support'
import { posixCurrentBootIdentityAssignment } from './remote-install-lock-boot-identity'
import { posixEndedPidNamespaceShellFunction } from './cerudend-ended-pid-namespace-shell'
import { posixLaunchMutexOwnerGoneFunction } from './cerudend-launch-mutex-owner'
import {
  CERUDEND_PROBE_ANSWERS,
  posixRelaunchProbeVerdictCases
} from './cerudend-relaunch-probe-verdict'

// A slot's PID marker can be empty or garbled after a crash; these shell pieces write it safely and judge it fail-closed (#51014).

/** Shell that records `value` at `path` via temp file and rename, so an interrupted write leaves no empty marker. */
export function writeCerudendPidAtomicallyCommand(value: string, path: string): string {
  return `{ echo ${value} > "${path}.tmp.$$" && mv -f "${path}.tmp.$$" "${path}" || { rm -f "${path}.tmp.$$"; false; }; }`
}

/** Defines `cerudend_slot_busy L S [B]` (0 another process's argv names an entry, 1 none, 2 unprovable) and `cerudend_unnamed`. */
export function posixSlotProcessScanShellFunction(): string {
  // The glob expands before this shell forks a reader, so only $$ and $PPID can be the probe.
  // A listed process whose argv cannot be read may run the slot, so it is unprovable, not absent.
  const viaProc =
    'for cerudend_sp in /proc/[0-9]*; do cerudend_sp=${cerudend_sp#/proc/}; ' +
    '{ [ "$cerudend_sp" = "$$" ] || [ "$cerudend_sp" = "$PPID" ]; } && continue; ' +
    'cerudend_sa=$(tr "\\000" " " 2>/dev/null < "/proc/$cerudend_sp/cmdline") || ' +
    '{ [ -e "/proc/$cerudend_sp" ] && return 2; continue; }; ' +
    'case "$cerudend_sa" in *"$1"* | *"$2"*) return 0;; esac; ' +
    // Standalone Bun slots also run BUN_BE_BUN children (detached PTY daemon, CLI); match the server flag.
    'if [ -n "$3" ]; then case "$cerudend_sa" in *"$3 --json"*) return 0;; esac; fi; done; return 1;'
  // A subshell that has not exec'd ps yet carries this shell's argv, so skip this shell's children.
  // The match is printed, not exited on, so no shell's last-pipeline-stage semantics matter.
  const viaPs =
    'cerudend_sl=$(ps -A -ww -o pid= -o ppid= -o args= 2>/dev/null) && [ -n "$cerudend_sl" ] || return 2; ' +
    'cerudend_sm=$(printf "%s\\n" "$cerudend_sl" | while read -r cerudend_sp cerudend_spp cerudend_sa; do ' +
    '{ [ "$cerudend_sp" = "$$" ] || [ "$cerudend_sp" = "$PPID" ] || [ "$cerudend_spp" = "$$" ]; } && continue; ' +
    // The leading "(" keeps older bash parsers from closing $( at the pattern's ")".
    'case "$cerudend_sa" in (*"$1"* | *"$2"*) echo busy; break;; esac; ' +
    'if [ -n "$3" ]; then case "$cerudend_sa" in (*"$3 --json"*) echo busy; break;; esac; fi; done); ' +
    '[ -n "$cerudend_sm" ] && return 0; return 1;'
  return (
    `cerudend_slot_busy() { if [ -r /proc/self/cmdline ]; then ${viaProc} fi; ${viaPs} }; ` +
    // A marker naming no PID is stale only when no process runs this slot.
    'cerudend_unnamed() { cerudend_slot_busy "$cerudend_launcher" "$cerudend_server" "$cerudend_standalone"; ' +
    'case $? in 1) echo DEAD;; *) echo UNKNOWN;; esac; };'
  )
}

/** Marker line printed before the incumbent PID when a launch reuses an already-running slot process (#59592). */
export const CERUDEND_LAUNCH_REUSED_MARKER = 'CERUDEND_LAUNCH_REUSED'
/** Marker line printed before exiting nonzero when the launch guard aborts before spawning any process (#59592). */
export const CERUDEND_LAUNCH_BLOCKED_MARKER = 'CERUDEND_LAUNCH_BLOCKED'
/** Key of the line after that marker naming the refusing check, a short code that `describeCerudendLaunchBlocked` spells out. */
export const CERUDEND_LAUNCH_BLOCKED_REASON_KEY = 'CERUDEND_LAUNCH_BLOCKED_REASON'
/** Marker line printed immediately after this launch attempt spawns a candidate process (#59592). */
export const CERUDEND_LAUNCH_SPAWNED_MARKER = 'CERUDEND_LAUNCH_SPAWNED'

/** Defines `cerudend_matches_args ARGS` verifying strict server argv boundaries (never shells or probes mentioning the path). */
export function posixSlotServerArgsMatchShellFunction(): string {
  return (
    'cerudend_matches_args() { cerudend_s=$1; ' +
    'while :; do case "$cerudend_s" in " "* | "\t"*) cerudend_s=${cerudend_s#?} ;; *) break ;; esac; done; ' +
    '[ -n "$cerudend_s" ] || return 1; ' +
    'for cerudend_f in --json --bind --port; do ' +
    'case "$cerudend_s" in "$cerudend_standalone $cerudend_f" | "$cerudend_standalone $cerudend_f "*) return 0 ;; esac; done; ' +
    'cerudend_pre=; ' +
    'for cerudend_e in "$cerudend_launcher" "$cerudend_server"; do for cerudend_f in --json --bind --port; do ' +
    'case "$cerudend_s" in *" $cerudend_e $cerudend_f" | *" $cerudend_e $cerudend_f "*) cerudend_pre=${cerudend_s%%" $cerudend_e $cerudend_f"*}; break 2 ;; esac; done; done; ' +
    '[ -n "$cerudend_pre" ] || return 1; ' +
    // Strip trailing runtime --flags from the end so paths containing " -- " (e.g. "/home/dev -- work/.../node") stay intact.
    'cerudend_rt=$cerudend_pre; while :; do case "$cerudend_rt" in ' +
    '*" --"*) cerudend_tail=${cerudend_rt##*" "}; case "$cerudend_tail" in ' +
    '--*) case "$cerudend_tail" in */* | *\'"\'* | *"\'"* | *";"* | *"*"* | *"?"* | *"["*) break ;; ' +
    '*) cerudend_rt=${cerudend_rt%" $cerudend_tail"} ;; esac ;; *) break ;; esac ;; *) break ;; esac; done; ' +
    'case "$cerudend_rt" in "") return 1 ;; /*) [ -x "$cerudend_rt" ] || case "$cerudend_rt" in *\'"\'* | *";"* | *"|"* | *"&"* | *" -"* | *" /"*) return 1 ;; esac ;; *" "* | *"\t"*) return 1 ;; esac; ' +
    'if { [ -n "${cerudend_runtime:-}" ] && [ "$cerudend_rt" = "$cerudend_runtime" ]; } || { [ -n "${cerudend_legacy_rt:-}" ] && [ "$cerudend_rt" = "$cerudend_legacy_rt" ]; }; then return 0; fi; ' +
    `case "\${cerudend_rt##*/}" in node | node[0-9.]* | nodejs | bun | bun[0-9.]* | ${CERUDEND_BUN_RUNTIME_FILENAME} | electron) return 0;; *) return 1;; esac; };`
  )
}

/** Defines `cerudend_slot_live_pid`: 0 found (`cerudend_live_pid`), 1 confirmed none, 2 inconclusive, 3 a matching server we cannot signal: kill -0 failed with anything but ESRCH (EPERM in practice, another UID). */
export function posixSlotLivePidShellFunction(): string {
  // Under hidepid=1 or shared hosts only processes whose UID can own this slot (or unverifiable UID) make unreadable /proc cmdline inconclusive.
  const procOwnFn =
    'cerudend_proc_own() { cerudend_pid_state "$1"; [ $? -ne 1 ] || return 1; cerudend_puid=$(stat -c %u "/proc/$1" 2>/dev/null); ' +
    '[ -z "$cerudend_puid" ] || [ -z "$cerudend_suid" ] || [ "$cerudend_puid" = "$cerudend_suid" ] || { [ -n "$cerudend_puid_pid" ] && [ "$cerudend_puid" = "$cerudend_puid_pid" ]; }; }; '
  // Prefer one `ps` snapshot (O(1) spawns on busy hosts), falling back to raw /proc if `ps` truncates argv despite -ww, and checking raw /proc cmdline for Unicode paths (#65477).
  const viaPs =
    'cerudend_sl=$(ps -A -ww -o pid= -o ppid= -o args= 2>/dev/null) || cerudend_sl=; ' +
    'if [ -n "$cerudend_sl" ] && [ -r "/proc/$$/cmdline" ]; then cerudend_scl=$(tr "\\000" " " 2>/dev/null < "/proc/$$/cmdline"); cerudend_sps=$(ps -ww -o args= -p "$$" 2>/dev/null); [ "${#cerudend_sps}" -lt "$(( ${#cerudend_scl} - 4 ))" ] && cerudend_sl=; fi; ' +
    'if [ -n "$cerudend_sl" ]; then ' +
    'cerudend_ps_res=$(printf "%s\\n" "$cerudend_sl" | { cerudend_ps_hit=0; while read -r cerudend_sp cerudend_spp cerudend_sa; do ' +
    '{ [ "$cerudend_sp" = "$$" ] || [ "$cerudend_sp" = "$PPID" ] || [ "$cerudend_spp" = "$$" ]; } && continue; ' +
    'if cerudend_matches_args "$cerudend_sa"; then ' +
    'cerudend_pid_state "$cerudend_sp"; case $? in (0) printf "PID:%s\\n" "$cerudend_sp"; cerudend_ps_hit=1; break;; (2) printf "EPERM\\n"; cerudend_ps_hit=1; break;; esac; fi; ' +
    'case "$cerudend_sa" in (\\[?*) if [ -e "/proc/$cerudend_sp" ] && [ ! -r "/proc/$cerudend_sp/cmdline" ] && cerudend_proc_own "$cerudend_sp"; then printf "UNK\\n"; cerudend_ps_hit=1; break; fi ;; (*"cerudend.js"* | *"cerudend-server.js"* | *"/cerudend --"*) ' +
    'if [ -r "/proc/$cerudend_sp/cmdline" ]; then ' +
    'if cerudend_raw=$(tr "\\000" " " 2>/dev/null < "/proc/$cerudend_sp/cmdline"); then ' +
    'if cerudend_matches_args "$cerudend_raw"; then cerudend_pid_state "$cerudend_sp"; case $? in (0) printf "PID:%s\\n" "$cerudend_sp"; cerudend_ps_hit=1; break;; (2) printf "EPERM\\n"; cerudend_ps_hit=1; break;; esac; fi; ' +
    'elif [ -e "/proc/$cerudend_sp" ] && cerudend_proc_own "$cerudend_sp"; then printf "UNK\\n"; cerudend_ps_hit=1; break; fi; ' +
    'elif [ -e "/proc/$cerudend_sp" ] && [ -r /proc/self/cmdline ] && cerudend_proc_own "$cerudend_sp"; then printf "UNK\\n"; cerudend_ps_hit=1; break; fi;; esac; done; [ "$cerudend_ps_hit" = 0 ] && printf "NONE\\n"; }); ' +
    'case "$cerudend_ps_res" in PID:*) cerudend_live_pid=${cerudend_ps_res#PID:}; return 0;; NONE) return 1;; EPERM) return 3;; *) return 2;; esac; fi; '
  const viaProc =
    '[ -r /proc/self/cmdline ] || return 2; ' +
    'cerudend_unreadable=0; ' +
    'for cerudend_sp in /proc/[0-9]*; do cerudend_sp=${cerudend_sp#/proc/}; ' +
    '{ [ "$cerudend_sp" = "$$" ] || [ "$cerudend_sp" = "$PPID" ]; } && continue; ' +
    'cerudend_sa=$(tr "\\000" " " 2>/dev/null < "/proc/$cerudend_sp/cmdline") || cerudend_sa=$(tr "\\000" " " 2>/dev/null < "/proc/$cerudend_sp/cmdline") || { cerudend_proc_own "$cerudend_sp" && cerudend_unreadable=1; continue; }; ' +
    'if cerudend_matches_args "$cerudend_sa"; then cerudend_pid_state "$cerudend_sp"; case $? in 0) cerudend_live_pid=$cerudend_sp; return 0;; 2) return 3;; esac; fi; done; ' +
    '[ "$cerudend_unreadable" = 1 ] && return 2; return 1;'
  return `${procOwnFn}cerudend_slot_live_pid() { cerudend_live_pid=; if [ -r /proc/self/cmdline ]; then cerudend_suid=$(stat -c %u "$cerudend_ldir" 2>/dev/null || id -u 2>/dev/null); cerudend_puid_pid=$(stat -c %u "$cerudend_pid" 2>/dev/null); fi; ${viaPs}${viaProc} };`
}

/** Assigns `cerudend_lboot` (boot + PID-namespace identity) and `cerudend_pns` (Linux PID-ns inode) consistently across mutex holders. */
export function posixLaunchBootIdentityAssignment(host: RemoteHostPlatform): string {
  const pidNs =
    host.os === 'darwin'
      ? 'cerudend_pns=;'
      : 'cerudend_pns=$(readlink /proc/self/ns/pid 2>/dev/null); cerudend_pns=${cerudend_pns#*:}; ' +
        'if [ -z "$cerudend_lboot" ] && [ -n "$kernel_boot_id" ] && [ -n "$cerudend_pns" ]; then cerudend_lboot="linux:$kernel_boot_id:/$cerudend_pns"; ' +
        'elif [ -n "$cerudend_lboot" ] && [ -n "$cerudend_pns" ]; then case "$cerudend_lboot" in *:*:*) cerudend_lboot="$cerudend_lboot/$cerudend_pns" ;; *:*) cerudend_lboot="$cerudend_lboot:$cerudend_pns" ;; esac; fi;'
  return `${posixCurrentBootIdentityAssignment(host, 'cerudend_lboot')} ${pidNs}`
}

/** Assigns validated persistent `cerudend_lmid` matching `profileStateAccessMachineIdentity()` (rejecting all-zero placeholders). */
export function posixMachineIdAssignment(host: RemoteHostPlatform): string {
  return host.os === 'darwin'
    ? 'cerudend_lmid=$(ioreg -rd1 -c IOPlatformExpertDevice 2>/dev/null | sed -n \'s/.*"IOPlatformUUID" = "\\([^"]*\\)".*/\\1/p\' | head -n 1 | tr "A-Z" "a-z"); case "$cerudend_lmid" in *[!0-9a-f-]* | 00000000-0000-0000-0000-000000000000) cerudend_lmid= ;; ????????-????-????-????-????????????) ;; *) cerudend_lmid= ;; esac;'
    : 'cerudend_lmid=$(cat /etc/machine-id 2>/dev/null || cat /var/lib/dbus/machine-id 2>/dev/null || :); cerudend_lmid=$(printf "%s" "$cerudend_lmid" | tr "A-Z" "a-z"); case "$cerudend_lmid" in *[!0-9a-f]* | 00000000000000000000000000000000) cerudend_lmid= ;; ????????????????????????????????) ;; *) cerudend_lmid= ;; esac;'
}

/** Per-slot mutex + live-incumbent guard so duplicate/concurrent launches never clobber live markers (#59592). */
export function posixSlotLaunchGuardCommands(args: {
  host: RemoteHostPlatform
  lockPath: string
  pidFile: string
  readinessFile: string
  slotBootTag: string
  crossNsProbe: string
  launcher: string
  server: string
  standalone: string
  legacyNodePath?: string
}): string[] {
  const machineIdAssignment = posixMachineIdAssignment(args.host)
  const dataRootOwnedCheck =
    // Prove userDataDir belongs to this host/launch before treating REFUSED or CLEAN probes as exit evidence.
    'cerudend_data_root_owned=0; if [ "$cerudend_is_local_fs" = 1 ] || [ "$cerudend_same_machine" = 1 ]; then ' +
    'if [ -n "$cerudend_pb" ]; then [ "$(cat "$cerudend_data_boot" 2>/dev/null)" = "$cerudend_pb" ] && cerudend_data_root_owned=1; ' +
    'elif [ "$cerudend_is_local_fs" = 1 ]; then cerudend_pm_bid=$(head -n 1 "$cerudend_pm_file" 2>/dev/null); cerudend_cur_bid=$(cat /proc/sys/kernel/random/boot_id 2>/dev/null); ' +
    '[ -n "$cerudend_pm_bid" ] && [ "$cerudend_pm_bid" = "$cerudend_cur_bid" ] && cerudend_legacy_data_owned && cerudend_data_root_owned=1; fi; fi;'
  const bootTimeAssignment =
    args.host.os === 'darwin'
      ? 'cerudend_bt=${cerudend_lboot#darwin:};'
      : 'cerudend_bt=$(while read -r cerudend_k cerudend_v _; do [ "$cerudend_k" = "btime" ] && { printf "%s" "$cerudend_v"; break; }; done < /proc/stat 2>/dev/null);'
  const localPathCheckFn =
    args.host.os === 'darwin'
      ? 'cerudend_path_is_local() { [ "$(df -l "$1" 2>/dev/null | wc -l)" -ge 2 ]; };'
      : 'cerudend_path_is_local() { ' +
        'cerudend_mp=$(stat -c %m "$1" 2>/dev/null); ' +
        'case "$cerudend_mp" in /*) ;; *) cerudend_mp=$(df -P "$1" 2>/dev/null | { read -r _; read -r _ _ _ _ _ cerudend_m && printf "%s" "$cerudend_m"; }) ;; esac; ' +
        'case "$cerudend_mp" in *" "* | *"\\\\"*) cerudend_mp_esc=$(printf "%s" "$cerudend_mp" | sed \'s/\\\\/\\\\134/g; s/ /\\\\040/g\') ;; *) cerudend_mp_esc=$cerudend_mp ;; esac; ' +
        'cerudend_fstype=; cerudend_fsrc=; ' +
        'if [ -n "$cerudend_mp_esc" ] && [ -r /proc/self/mountinfo ]; then ' +
        'while read -r _ _ _ _ cerudend_m5 cerudend_mrest; do ' +
        'if [ "$cerudend_m5" = "$cerudend_mp_esc" ]; then cerudend_mafter=${cerudend_mrest#*" - "}; ' +
        'if [ "$cerudend_mafter" != "$cerudend_mrest" ]; then cerudend_fstype=${cerudend_mafter%% *}; cerudend_fsrc=${cerudend_mafter#* }; cerudend_fsrc=${cerudend_fsrc%% *}; fi; fi; ' +
        'done < /proc/self/mountinfo; fi; ' +
        'case "$cerudend_fsrc" in //*) cerudend_fstype= ;; /dev/*) ;; *:*) cerudend_fstype= ;; esac; ' +
        'case "$cerudend_fstype" in ' +
        'ext2 | ext3 | ext4 | xfs | btrfs | zfs | f2fs | jfs | reiserfs | bcachefs | tmpfs | ramfs | overlay | overlayfs | ecryptfs | vfat | exfat | ntfs | ntfs3 | apfs | hfsplus | ufs | nilfs2 | erofs | squashfs) return 0 ;; ' +
        'fuseblk) case "$cerudend_fsrc" in /dev/*) return 0 ;; esac ;; esac; return 1; };'
  const devFlag = args.host.os === 'darwin' ? '-f %d' : '-c %d'
  const fileMtimeExpr = (varName: string): string =>
    args.host.os === 'darwin'
      ? `stat -f %m "$${varName}" 2>/dev/null`
      : `stat -c %Y "$${varName}" 2>/dev/null`
  const flockAcquire =
    args.host.os === 'darwin'
      ? ''
      : 'if cerudend_path_is_local "$cerudend_sd" && command -v flock >/dev/null 2>&1 && { command exec 9>>"$cerudend_llock.flk"; } 2>/dev/null; then while :; do cerudend_fe=$(LC_ALL=C flock -x -n 9 2>&1); cerudend_fr=$?; if [ "$cerudend_fr" -eq 0 ]; then cerudend_flk=flock; break; elif [ "$cerudend_fr" -eq 1 ] && [ -z "$cerudend_fe" ]; then [ "$(date +%s)" -ge "$cerudend_lend" ] && cerudend_guard_abort M1; cerudend_wstep; else exec 9>&-; break; fi; done; fi; '
  const localRebootCheck =
    `cerudend_pm_mt=$(${fileMtimeExpr('cerudend_need_reboot_check')}); ` +
    'cerudend_is_local_fs=0; cerudend_path_is_local "$cerudend_need_reboot_check" && cerudend_is_local_fs=1; ' +
    'cerudend_same_machine=0; [ -n "$cerudend_lmid" ] && [ "$cerudend_pb_mid" = "$cerudend_lmid" ] && cerudend_same_machine=1; ' +
    'if [ "$cerudend_is_local_fs" = 1 ]; then ' +
    'case "$cerudend_pm_mt:$cerudend_bt" in [0-9]*:[0-9]*) [ "$cerudend_pm_mt" -lt "$cerudend_bt" ] && cerudend_local_reboot=1 ;; esac; fi; ' +
    'if [ "$cerudend_local_reboot" = 0 ]; then ' +
    `${dataRootOwnedCheck} cerudend_ns_probe=$(cerudend_ns_probe_fn); ` +
    `case "$cerudend_ns_probe" in ${posixRelaunchProbeVerdictCases(args.host, fileMtimeExpr)} esac; fi;`
  const inData = (name: string): string => `"$cerudend_ud/${name}"`
  return [
    `cerudend_llock=${args.lockPath}; cerudend_rfile=${args.readinessFile}; cerudend_data_boot=${inData(`.cerudend-launch-boot-${args.slotBootTag}`)}; cerudend_devices_file=${inData(DEVICE_REGISTRY_FILENAME)};`,
    `cerudend_host_inst_file=${inData(HOST_INSTALLATION_FILENAME)}; cerudend_keypair_file=${inData(E2EE_KEYPAIR_FILENAME)}; cerudend_meta_file=${inData(PRIMARY_RUNTIME_METADATA_FILE)}; cerudend_inst_lock=${inData(CERUDEND_LOCK_FILE_NAME)};`,
    // Define once so WSL direct-exec commands stay well under MAX_COMMAND_LINE_CHARS.
    // The answer is the probe's last non-empty line (a runtime may warn on stdout first); only a known answer is echoed.
    `cerudend_ns_probe_fn() { cerudend_npo=$( { ${args.crossNsProbe}; } | LC_ALL=C tr -d '\\r' | LC_ALL=C sed -n '/[^[:space:]]/h; \${x;p;}'); case "$cerudend_npo" in ${CERUDEND_PROBE_ANSWERS}) echo "$cerudend_npo" ;; *) echo OTHER ;; esac; }; cerudend_login_umask=$(umask); umask 077; ` +
      `cerudend_rfile_ready() { [ -s "$cerudend_rfile" ] || return 1; [ "$(head -c ${CERUDEND_READINESS_MAX_BYTES + 1} "$cerudend_rfile" 2>/dev/null | wc -c)" -le ${CERUDEND_READINESS_MAX_BYTES} ] || return 2; head -c ${CERUDEND_READINESS_MAX_BYTES} "$cerudend_rfile" 2>/dev/null | grep -q '"ceruden_server_ready"'; };`,
    'cerudend_jstr() { sed -n \'s/.*"\'"$1"\'"[[:space:]]*:[[:space:]]*"\\([^"]*\\)".*/\\1/p\' ${2:+"$2"} 2>/dev/null | head -n 1; }; ' +
      'cerudend_legacy_data_owned() { ' +
      'cerudend_rfile_ready || return 1; ' +
      `cerudend_rdev=$(head -c ${CERUDEND_READINESS_MAX_BYTES} "$cerudend_rfile" 2>/dev/null | cerudend_jstr deviceId); ` +
      '[ -n "$cerudend_rdev" ] && grep -qF "\\"$cerudend_rdev\\"" "$cerudend_devices_file" 2>/dev/null && return 0; ' +
      `cerudend_rcode=$(head -c ${CERUDEND_READINESS_MAX_BYTES} "$cerudend_rfile" 2>/dev/null | sed -n 's/.*"url"[[:space:]]*:[[:space:]]*"ceruden:\\/\\/pair?code=\\([^"&]*\\)".*/\\1/p' | head -n 1); ` +
      'if [ -n "$cerudend_rcode" ]; then ' +
      'case $(( ${#cerudend_rcode} % 4 )) in 2) cerudend_rcode="$cerudend_rcode==" ;; 3) cerudend_rcode="$cerudend_rcode=" ;; esac; ' +
      'cerudend_rdec=$(printf "%s" "$cerudend_rcode" | tr "_-" "/+" | { base64 -d 2>/dev/null || base64 -D 2>/dev/null; }); ' +
      'cerudend_inst=$(cerudend_jstr installationId "$cerudend_host_inst_file"); [ -n "$cerudend_inst" ] && case "$cerudend_rdec" in *"\\"$cerudend_inst\\""*) return 0 ;; esac; ' +
      'cerudend_pk=$(cerudend_jstr publicKeyB64 "$cerudend_keypair_file"); [ -n "$cerudend_pk" ] && case "$cerudend_rdec" in *"\\"$cerudend_pk\\""*) return 0 ;; esac; fi; ' +
      '{ [ -n "$cerudend_rdev" ] || [ -n "$cerudend_rcode" ]; } && return 1; ' +
      `if [ -e "$cerudend_meta_file" ]; then cerudend_rrt=$(head -c ${CERUDEND_READINESS_MAX_BYTES} "$cerudend_rfile" 2>/dev/null | cerudend_jstr runtimeId); [ -n "$cerudend_rrt" ] && grep -qF "\\"$cerudend_rrt\\"" "$cerudend_meta_file" 2>/dev/null; return $?; fi; ` +
      // Cleanly stopped legacy slot with pairing.available:false: boundEndpoint was already probed non-Ceruden/refused; require same local mount as slot.
      `${args.host.os === 'darwin' ? '' : '[ -n "$cerudend_pm" ] && '}{ [ -z "$cerudend_need_reboot_check" ] || [ "$cerudend_need_reboot_check" = "$cerudend_pm_file" ]; } && head -c ${CERUDEND_READINESS_MAX_BYTES} "$cerudend_rfile" 2>/dev/null | grep -q '"boundEndpoint"[[:space:]]*:[[:space:]]*"ws://' && cerudend_path_is_local "$cerudend_sd" && cerudend_path_is_local "$cerudend_ud" && cerudend_sdev=$(stat ${devFlag} "$cerudend_sd" 2>/dev/null) && cerudend_udev=$(stat ${devFlag} "$cerudend_ud" 2>/dev/null) && [ -n "$cerudend_sdev" ] && [ "$cerudend_sdev" = "$cerudend_udev" ]; };`,
    // Require kernel reboot or verified same-PID-namespace identity before treating cerudend.lock as dead on Linux.
    ...posixEndedPidNamespaceShellFunction(args.host),
    `cerudend_inst_lock_dead() { ` +
      'cerudend_lk_mid=$(cerudend_jstr machineIdentity "$cerudend_inst_lock"); ' +
      '{ [ -z "$cerudend_lk_mid" ] || { [ -n "$cerudend_lmid" ] && [ "$cerudend_lk_mid" = "$cerudend_lmid" ]; }; } || return 1; ' +
      `cerudend_lkm=$(${fileMtimeExpr('cerudend_inst_lock')}); ` +
      'case "$cerudend_lkm:$cerudend_bt" in [0-9]*:[0-9]*) [ "$cerudend_lkm" -lt "$cerudend_bt" ] && return 0 ;; esac; ' +
      `${
        args.host.os === 'darwin'
          ? 'cerudend_lk_pid=$(sed -n \'s/.*"pid"[[:space:]]*:[[:space:]]*\\([1-9][0-9]*\\).*/\\1/p\' "$cerudend_inst_lock" 2>/dev/null | head -n 1); case "$cerudend_lk_pid" in "" | 0* | *[!0-9]* | ??????????*) return 1 ;; esac; cerudend_pid_state "$cerudend_lk_pid"; [ $? -eq 1 ]; };'
          : 'cerudend_lk_bid=$(cerudend_jstr bootId "$cerudend_inst_lock"); cerudend_cur_bid=$(cat /proc/sys/kernel/random/boot_id 2>/dev/null); [ -n "$cerudend_lk_bid" ] && [ -n "$cerudend_cur_bid" ] && [ "$cerudend_lk_bid" != "$cerudend_cur_bid" ] && return 0; ' +
            'cerudend_lk_pns=$(cerudend_jstr linuxPidNs "$cerudend_inst_lock"); if [ -n "$cerudend_lk_pns" ]; then [ -n "$cerudend_pns" ] || return 1; if [ "$cerudend_lk_pns" != "$cerudend_pns" ]; then [ -n "$cerudend_lk_bid" ] && [ "$cerudend_lk_bid" = "$cerudend_cur_bid" ] && [ -n "$cerudend_lk_mid" ] && [ -n "$cerudend_lmid" ] && cerudend_pns_ended "$cerudend_lk_pns"; return $?; fi; else cerudend_lk_host=$(cerudend_jstr host "$cerudend_inst_lock"); { [ -z "$cerudend_lk_host" ] || [ "$cerudend_lk_host" = "$cerudend_lnode" ]; } || return 1; case "$cerudend_lkm" in [0-9]*) [ "$(($(date +%s) - cerudend_lkm))" -ge 300 ] || return 1 ;; *) return 1 ;; esac; fi; ' +
            'cerudend_lk_pid=$(sed -n \'s/.*"pid"[[:space:]]*:[[:space:]]*\\([1-9][0-9]*\\).*/\\1/p\' "$cerudend_inst_lock" 2>/dev/null | head -n 1); case "$cerudend_lk_pid" in "" | 0* | *[!0-9]* | ??????????*) return 1 ;; esac; ' +
            'cerudend_lk_st=$(cerudend_jstr linuxStartTicks "$cerudend_inst_lock"); case "$cerudend_lk_st" in *[!0-9]*) cerudend_lk_st= ;; esac; cerudend_pid_state "$cerudend_lk_pid"; cerudend_lks=$?; [ "$cerudend_lks" -eq 1 ] && return 0; [ "$cerudend_lks" -eq 0 ] && [ -n "$cerudend_lk_st" ] && { cerudend_lk_cs=$(cerudend_pstart "$cerudend_lk_pid" 2>/dev/null); [ -n "$cerudend_lk_cs" ] && [ "$cerudend_lk_cs" != "$cerudend_lk_st" ]; }; };'
      }`,
    posixProcessAliveShellFunction(),
    // 0 live same-UID, 1 proven absent/zombie, 2 EPERM/unverifiable (foreign UID).
    `cerudend_pid_state() { cerudend_pe=$(LC_ALL=C kill -0 "$1" 2>&1) || { case "$cerudend_pe" in ${POSIX_NO_SUCH_PROCESS_CASE}) return 1;; *) return 2;; esac; }; ` +
      'cerudend_st=$(ps -o stat= -p "$1" 2>/dev/null) && [ -n "$cerudend_st" ] || cerudend_st=$(cat "/proc/$1/stat" 2>/dev/null) && cerudend_st=${cerudend_st##*") "}; ' +
      'case "$cerudend_st" in Z*) return 1;; esac; return 0; };',
    posixProcessArgsShellFunction(),
    `cerudend_launcher=${args.launcher}; cerudend_server=${args.server}; cerudend_standalone=${args.standalone};${args.legacyNodePath !== undefined ? ` cerudend_legacy_rt=${quotePosixShell(args.legacyNodePath)};` : ''}`,
    posixSlotServerArgsMatchShellFunction(),
    'cerudend_matches_slot() { { [ "$1" = "$$" ] || [ "$1" = "$PPID" ]; } && return 1; ' +
      'cerudend_ma=$(cerudend_args "$1") || return 1; cerudend_matches_args "$cerudend_ma"; };',
    posixSlotLivePidShellFunction(),
    // Single universal POSIX mutex (mkdir + host/boot/PID-scoped owner file + start-time identity + rmdir; no unmatched globs for zsh NOMATCH).
    'cerudend_lock_claim() { cerudend_oc=$(ls -1 "$1" 2>/dev/null | grep -c "^owner\\."); [ "${cerudend_oc:-0}" -eq 1 ] && [ -e "$1/$cerudend_ofile" ]; }; ' +
      'cerudend_pstart() { if cerudend_ps=$(cat "/proc/$1/stat" 2>/dev/null); then printf "%s\\n" "${cerudend_ps##*") "}" | { read -r _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ _ cerudend_p20 _ && printf "%s" "$cerudend_p20"; }; else TZ=UTC LC_ALL=C ps -o lstart= -p "$1" 2>/dev/null; fi; }; ' +
      `cerudend_guard_abort() { printf "%s\\n%s=%s\\n" ${CERUDEND_LAUNCH_BLOCKED_MARKER} ${CERUDEND_LAUNCH_BLOCKED_REASON_KEY} "$1"; exit 1; }; ${posixLaunchMutexOwnerGoneFunction(args.host, fileMtimeExpr)} cerudend_owner_here() { [ -n "$cerudend_lboot" ] && { [ "$1" = "$cerudend_lboot" ] || { [ -n "$cerudend_pns" ] && [ "\${1%:*}" = "\${cerudend_lboot%:*}" ] && [ "\${1#*/}" = "$cerudend_pns" ]; }; }; }; cerudend_fin_boot() { [ -n "$cerudend_lboot" ] && [ "$cerudend_flk" = flock ] || return 0; cerudend_pbt="$cerudend_pid-boot.tmp.$$"; printf "%s\\n%s\\n" "$cerudend_lboot" "$cerudend_lmid" > "$cerudend_pbt" 2>/dev/null && command mv -f "$cerudend_pbt" "$cerudend_pid-boot" 2>/dev/null || { rm -f "$cerudend_pbt" 2>/dev/null; return 1; }; }; ` +
      'cerudend_wstep() { sleep 0.05 2>/dev/null || sleep 1; }; ' +
      `${posixLaunchBootIdentityAssignment(args.host)} ${bootTimeAssignment} ${machineIdAssignment} ${localPathCheckFn} ` +
      'cerudend_lnode=$(uname -n 2>/dev/null || :); cerudend_lid=${cerudend_lmid:-$cerudend_lnode}; cerudend_self_start=$(cerudend_pstart "$$" 2>/dev/null || :); ' +
      'cerudend_otag=$(printf "%s" "${cerudend_lid:-local}_${cerudend_lboot:-noboot}" | tr -c "A-Za-z0-9_-" "_"); cerudend_ofile="owner.${cerudend_otag}.$$"; ' +
      'cerudend_ldir="$cerudend_llock.d"; cerudend_ltmp="$cerudend_llock.tmp.${cerudend_otag}.$$"; cerudend_ticket=; cerudend_spid=; cerudend_dbt=; cerudend_pbt=; cerudend_dbb=; cerudend_lheld=0; cerudend_flk=; ' +
      'trap \'rm -f "$cerudend_ltmp" ${cerudend_dbt:+"$cerudend_dbt"} ${cerudend_pbt:+"$cerudend_pbt"} ${cerudend_dbb:+"$cerudend_dbb"} ${cerudend_ticket:+"$cerudend_ticket"} ${cerudend_spid:+"$cerudend_spid" "$cerudend_spid.tmp"} 2>/dev/null; if [ "$cerudend_lheld" = 1 ]; then rm -f "$cerudend_ldir/$cerudend_ofile" 2>/dev/null; rmdir "$cerudend_ldir" 2>/dev/null; fi; exec 9>&- 2>/dev/null\' EXIT; ' +
      "trap 'exit 129' HUP; trap 'exit 130' INT; trap 'exit 143' TERM; " +
      `cerudend_lend=$(($(date +%s) + 11)); ${flockAcquire}` +
      'cerudend_lempty=0; while :; do ' +
      'if mkdir "$cerudend_ldir" 2>/dev/null; then ' +
      'if printf "%s\\n%s\\n%s\\n%s\\n" "$cerudend_lboot" "$cerudend_self_start" "$cerudend_lid" "$cerudend_flk" > "$cerudend_ltmp" 2>/dev/null && { ln "$cerudend_ltmp" "$cerudend_ldir/$cerudend_ofile" 2>/dev/null || { [ ! -e "$cerudend_ldir/$cerudend_ofile" ] && command mv "$cerudend_ltmp" "$cerudend_ldir/$cerudend_ofile" 2>/dev/null; }; }; then ' +
      'rm -f "$cerudend_ltmp" 2>/dev/null; ' +
      'if cerudend_lock_claim "$cerudend_ldir"; then cerudend_lheld=1; break; fi; ' +
      'rm -f "$cerudend_ldir/$cerudend_ofile" 2>/dev/null; rmdir "$cerudend_ldir" 2>/dev/null; ' +
      'else rm -f "$cerudend_ltmp" 2>/dev/null; rmdir "$cerudend_ldir" 2>/dev/null; fi; ' +
      'else cerudend_seen=0; cerudend_owners=$(ls -1 "$cerudend_ldir" 2>/dev/null | grep "^owner\\."); ' +
      'if [ -n "$cerudend_owners" ]; then cerudend_seen=1; cerudend_lempty=0; ' +
      'printf "%s\\n" "$cerudend_owners" | while IFS= read -r cerudend_on; do cerudend_of="$cerudend_ldir/$cerudend_on"; [ -e "$cerudend_of" ] || continue; ' +
      'cerudend_lp=${cerudend_on##*.}; ' +
      'cerudend_oh=$(head -n 1 "$cerudend_of" 2>/dev/null); cerudend_os=$(sed -n "2p" "$cerudend_of" 2>/dev/null); cerudend_omid=$(sed -n "3p" "$cerudend_of" 2>/dev/null); cerudend_oflk=$(sed -n "4p" "$cerudend_of" 2>/dev/null); ' +
      'case "$cerudend_lp" in "" | 0* | *[!0-9]* | ??????????* ) ;; * ) ' +
      'cerudend_reclaim=0; cerudend_owner_gone && cerudend_reclaim=1; ' +
      'if [ "$cerudend_reclaim" = 1 ]; then rm -f "$cerudend_of" 2>/dev/null; rmdir "$cerudend_ldir" 2>/dev/null; fi;; esac; done; fi; ' +
      'if [ "$cerudend_seen" = 0 ] && [ -d "$cerudend_ldir" ]; then ' +
      'cerudend_lempty=$((cerudend_lempty + 1)); [ "$cerudend_lempty" -ge 5 ] && { rmdir "$cerudend_ldir" 2>/dev/null; cerudend_lempty=0; }; fi; fi; ' +
      '[ "$(date +%s)" -ge "$cerudend_lend" ] && cerudend_guard_abort M2; ' +
      'cerudend_wstep; done;',
    // Never replace markers from another host or isolated PID namespace; verify boot+PID-ns identity independently of hostname.
    `cerudend_pm_file="$cerudend_pid${CERUDEND_PID_MACHINE_FILENAME.slice(CERUDEND_PID_FILENAME.length)}";`,
    'cerudend_pm_boot_file="$cerudend_pid-boot";',
    'cerudend_pb=$(head -n 1 "$cerudend_pm_boot_file" 2>/dev/null); cerudend_pb_mid=$(sed -n "2p" "$cerudend_pm_boot_file" 2>/dev/null); cerudend_pb_st=$(sed -n "3p" "$cerudend_pm_boot_file" 2>/dev/null); cerudend_pm=$(cat "$cerudend_pm_file" 2>/dev/null); ' +
      'cerudend_need_reboot_check=; ' +
      'if [ -n "$cerudend_pb" ]; then ' +
      'cerudend_same_boot=0; ' +
      'if [ -n "$cerudend_lboot" ] && { [ "$cerudend_pb" = "$cerudend_lboot" ] || { [ -n "$cerudend_pns" ] && case "$cerudend_pb" in */*) [ "${cerudend_pb%:*}" = "${cerudend_lboot%:*}" ] && [ "${cerudend_pb##*/}" = "$cerudend_pns" ] ;; *) false ;; esac; }; }; then cerudend_same_boot=1; fi; ' +
      'if [ "$cerudend_same_boot" != 1 ] || { [ -n "$cerudend_pb_mid" ] && [ -n "$cerudend_lmid" ] && [ "$cerudend_pb_mid" != "$cerudend_lmid" ]; }; then cerudend_need_reboot_check=$cerudend_pm_boot_file; fi; ' +
      `elif [ -n "$cerudend_pm" ]; then cerudend_here=$(${CERUDEND_LAUNCH_MACHINE_COMMAND} 2>/dev/null); ` +
      '[ "$cerudend_pm" != "$cerudend_here" ] && cerudend_need_reboot_check=$cerudend_pm_file; fi; ' +
      'if [ -n "$cerudend_need_reboot_check" ]; then ' +
      `cerudend_local_reboot=0; ${localRebootCheck} ` +
      '[ "$cerudend_local_reboot" = 1 ] || cerudend_guard_abort "F:$cerudend_ns_probe:$cerudend_is_local_fs$cerudend_data_root_owned"; fi;',
    `cerudend_cur_pid=$(cat ${args.pidFile} 2>/dev/null);`,
    'case "$cerudend_cur_pid" in "" | 0* | *[!0-9]* | ??????????* ) ;; ' +
      '* ) if [ "$cerudend_cur_pid" != "$$" ] && [ "$cerudend_cur_pid" != "$PPID" ]; then ' +
      'cerudend_pid_state "$cerudend_cur_pid"; cerudend_cps=$?; ' +
      'if [ "$cerudend_cps" -eq 0 ]; then ' +
      'if cerudend_cur_ma=$(cerudend_args "$cerudend_cur_pid"); then ' +
      `if cerudend_matches_args "$cerudend_cur_ma"; then printf "%s\\n%s\\n" ${CERUDEND_LAUNCH_REUSED_MARKER} "$cerudend_cur_pid"; exit 0; fi; ` +
      'elif cerudend_alive "$cerudend_cur_pid"; then cerudend_guard_abort P1; fi; ' +
      'elif [ "$cerudend_cps" -eq 2 ]; then ' +
      'if ! cerudend_cur_ma=$(cerudend_args "$cerudend_cur_pid") || cerudend_matches_args "$cerudend_cur_ma"; then cerudend_guard_abort P2; fi; fi; fi;; esac;',
    'cerudend_slot_live_pid; cerudend_scan_st=$?;',
    // Defer .cerudend-pid repair until the caller validates runtime metadata ownership so stale readiness is never promoted to LIVE.
    `if [ "$cerudend_scan_st" -eq 0 ] && [ -n "$cerudend_live_pid" ]; then printf "%s\\n%s\\n" ${CERUDEND_LAUNCH_REUSED_MARKER} "$cerudend_live_pid"; exit 0; fi;`,
    'case "$cerudend_scan_st" in 2) cerudend_guard_abort S1 ;; 3) cerudend_guard_abort S2 ;; esac;',
    // Unmarked slots, legacy .cerudend-pid-machine, or Linux hosts without PID-ns ID lack namespace identity; probe the data root before replacing markers.
    'if { [ -z "$cerudend_pb" ] || { [ -r /proc/self/cmdline ] && [ -z "$cerudend_pns" ]; }; } && [ -z "$cerudend_need_reboot_check" ]; then ' +
      'cerudend_leg_probe=$(cerudend_ns_probe_fn); ' +
      'case "$cerudend_leg_probe" in CLEAN | REFUSED | MISSING_SOCK) ' +
      'cerudend_rfile_ready; case $? in 0) cerudend_legacy_data_owned || cerudend_guard_abort U1 ;; 2) cerudend_guard_abort U2 ;; esac; ' +
      'if [ "$cerudend_leg_probe" = REFUSED ]; then { cerudend_path_is_local "$cerudend_meta_file" && { [ ! -e "$cerudend_inst_lock" ] || { cerudend_path_is_local "$cerudend_inst_lock" && cerudend_inst_lock_dead; }; }; } || cerudend_guard_abort U:REFUSED; fi; ' +
      'if [ "$cerudend_leg_probe" = MISSING_SOCK ]; then { [ -e "$cerudend_inst_lock" ] && cerudend_path_is_local "$cerudend_inst_lock" && cerudend_inst_lock_dead; } || cerudend_guard_abort U:MISSING_SOCK; fi ;; ' +
      'BAD_META) cerudend_rfile_ready; case $? in 0) cerudend_legacy_data_owned || cerudend_guard_abort U1 ;; 2) cerudend_guard_abort U2 ;; esac; cerudend_leg_ok=0; cerudend_leg_lk=; ' +
      `if [ -e "$cerudend_inst_lock" ]; then if cerudend_path_is_local "$cerudend_inst_lock"; then cerudend_leg_lk=1; cerudend_lkm=$(${fileMtimeExpr('cerudend_inst_lock')}); case "$cerudend_lkm" in [0-9]*) [ "$(($(date +%s) - cerudend_lkm))" -gt 30 ] && cerudend_inst_lock_dead && cerudend_leg_ok=1 ;; esac; fi; ` +
      `elif [ -e "$cerudend_meta_file" ] && cerudend_path_is_local "$cerudend_meta_file"; then cerudend_mm=$(${fileMtimeExpr('cerudend_meta_file')}); case "$cerudend_mm:$cerudend_bt" in [0-9]*:[0-9]*) [ "$cerudend_mm" -lt "$cerudend_bt" ] && cerudend_leg_ok=1 ;; esac; fi; [ "$cerudend_leg_ok" = 1 ] || { [ -z "$cerudend_leg_lk" ] || cerudend_guard_abort U:BAD_META:LOCK; cerudend_guard_abort U:BAD_META; } ;; ` +
      '*) cerudend_guard_abort "U:$cerudend_leg_probe" ;; esac; fi;'
  ]
}

/** Hold the launch lock until the launched PID has exec'd into the server (or exited); only abort proven hung wrappers. */
export function posixWaitForSlotExecCommand(pidExpr: string): string {
  return (
    'cerudend_eend=$(($(date +%s) + 10)); ' +
    `while [ "$(date +%s)" -lt "$cerudend_eend" ] && cerudend_alive ${pidExpr} && ! cerudend_matches_slot ${pidExpr}; do cerudend_wstep; done; ` +
    `if cerudend_matches_slot ${pidExpr}; then :; ` +
    `elif ! cerudend_alive ${pidExpr}; then [ ! -e "$cerudend_inst_lock" ] && [ ! -e "$cerudend_meta_file" ] && [ ! -s "$cerudend_rfile" ] && rm -f "$cerudend_pid-boot" "$cerudend_data_boot" 2>/dev/null || :; ` +
    `else cerudend_ea=$(cerudend_args ${pidExpr} 2>/dev/null); ` +
    'while :; do case "$cerudend_ea" in " "* | "\t"*) cerudend_ea=${cerudend_ea#?} ;; *) break ;; esac; done; ' +
    'case "$cerudend_ea" in sh\\ * | */sh\\ * | bash\\ * | */bash\\ * | dash\\ * | */dash\\ * | zsh\\ * | */zsh\\ * | ash\\ * | */ash\\ * | ksh\\ * | */ksh\\ *) ' +
    `case "$cerudend_ea" in *"cerudend_matches_slot()"* | *"cerudend-launch"*) kill ${pidExpr} 2>/dev/null || :; rm -f "$cerudend_pid" 2>/dev/null || :;; esac;; esac; ` +
    'exit 1; fi;'
  )
}
