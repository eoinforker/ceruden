import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

/**
 * `cerudend_owner_gone`: 0 when the launch-mutex owner file being judged (`$cerudend_of`, PID
 * `$cerudend_lp`, lines `$cerudend_oh` boot, `$cerudend_os` start, `$cerudend_omid` machine, `$cerudend_oflk`
 * flock) provably has no live owner, so the guard may remove it.
 * - An owner of this instance (exact boot line) is judged by its PID and start time alone.
 * - An owner naming this boot and PID-namespace id under another PID 1 start (a restarted instance
 *   that got the ended namespace's id back) is judged by its PID first. If that proves nothing (the
 *   PID now names a process we can't signal, or no start time), the cross-instance rules still
 *   apply: a held flock, an ended namespace, an owner file older than this boot.
 * - Any other owner gets only the cross-instance rules.
 */
export function posixLaunchMutexOwnerGoneFunction(
  host: RemoteHostPlatform,
  fileMtimeExpr: (varName: string) => string
): string {
  const endedNamespace =
    host.os === 'darwin'
      ? []
      : ['cerudend_owner_ns_ended "$cerudend_of" "$cerudend_oh" "$cerudend_omid" && return 0;']
  return [
    'cerudend_owner_gone() {',
    'cerudend_omm=0; { { [ -n "$cerudend_lid" ] && [ "$cerudend_omid" = "$cerudend_lid" ]; } || { [ -z "$cerudend_lmid" ] && cerudend_path_is_local "$cerudend_of"; }; } && cerudend_omm=1;',
    'cerudend_oexact=0; { { [ -n "$cerudend_lboot" ] && [ "$cerudend_oh" = "$cerudend_lboot" ] && [ "$cerudend_omm" = 1 ]; } || { [ -z "$cerudend_lboot" ] && [ -z "$cerudend_oh" ] && cerudend_path_is_local "$cerudend_of"; }; } && cerudend_oexact=1;',
    'if [ "$cerudend_oexact" = 1 ] || { [ "$cerudend_omm" = 1 ] && cerudend_owner_here "$cerudend_oh"; }; then',
    'cerudend_pid_state "$cerudend_lp"; cerudend_lps=$?; [ "$cerudend_lps" -eq 1 ] && return 0;',
    'if [ "$cerudend_lps" -eq 0 ] && [ -n "$cerudend_os" ]; then cerudend_cs=$(cerudend_pstart "$cerudend_lp" 2>/dev/null); [ -n "$cerudend_cs" ] && [ "$cerudend_cs" != "$cerudend_os" ] && return 0; fi;',
    '[ "$cerudend_oexact" = 1 ] && return 1; fi;',
    // Kernel flock spans Linux PID namespaces: holding FD 9 proves a same-kernel local flock owner exited.
    '[ "$cerudend_flk" = flock ] && [ "$cerudend_oflk" = flock ] && [ -n "$cerudend_lboot" ] && [ "${cerudend_oh%:*}" = "${cerudend_lboot%:*}" ] && cerudend_path_is_local "$cerudend_of" && return 0;',
    // Without flock on both sides, a same-kernel owner from an ended WSL PID namespace is still provably gone; otherwise require reboot.
    ...endedNamespace,
    `cerudend_om=$(${fileMtimeExpr('cerudend_of')});`,
    'case "$cerudend_om:$cerudend_bt" in [0-9]*:[0-9]*) [ "$cerudend_om" -lt "$cerudend_bt" ] && cerudend_path_is_local "$cerudend_of" && return 0 ;; esac; return 1; };'
  ].join(' ')
}
