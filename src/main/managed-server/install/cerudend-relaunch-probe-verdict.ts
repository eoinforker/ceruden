import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

/** Seconds a lock with no endpoint metadata must have stood: a live cerudend starting up publishes well within it. */
export const CERUDEND_UNPUBLISHED_LOCK_MIN_AGE_SECONDS = 30

/** The data-root probe's known answers; the guard maps anything else to OTHER before it reaches stdout. */
export const CERUDEND_PROBE_ANSWERS = 'CLEAN | REFUSED | MISSING_SOCK | BAD_META | BUSY | UNKNOWN'

/**
 * Case arms that set `cerudend_local_reboot=1` when the data-root probe proves a slot whose PID marker
 * names another boot or PID namespace has no live owner. Any other answer keeps the guard closed.
 * MISSING_SOCK and BAD_META are what an cerudend killed mid-start or mid-stop leaves (cerudend.lock with
 * no or stale endpoint metadata). Like REFUSED they need that lock's holder proven dead, and the
 * lock must name its PID namespace so the holder is never looked up in ours by PID alone.
 */
export function posixRelaunchProbeVerdictCases(
  host: RemoteHostPlatform,
  fileMtimeExpr: (varName: string) => string
): string {
  const lockHolderDead = 'cerudend_path_is_local "$cerudend_inst_lock" && cerudend_inst_lock_dead'
  const oldLock =
    `cerudend_bm_mt=$(${fileMtimeExpr('cerudend_inst_lock')}) && case "$cerudend_bm_mt" in [0-9]*) ` +
    `[ "$(($(date +%s) - cerudend_bm_mt))" -gt ${CERUDEND_UNPUBLISHED_LOCK_MIN_AGE_SECONDS} ] ;; *) false ;; esac`
  // REFUSED also passes with no cerudend.lock; the others need a named, dead holder (and BAD_META an old lock).
  const linuxOnly =
    host.os === 'darwin'
      ? ''
      : 'REFUSED | MISSING_SOCK | BAD_META) [ "$cerudend_is_local_fs" = 1 ] && [ "$cerudend_data_root_owned" = 1 ] && ' +
        `if [ -e "$cerudend_inst_lock" ]; then ${lockHolderDead} && { [ "$cerudend_ns_probe" = REFUSED ] || { [ -n "$(cerudend_jstr linuxPidNs "$cerudend_inst_lock")" ] && ` +
        `{ [ "$cerudend_ns_probe" = MISSING_SOCK ] || { ${oldLock}; }; }; }; }; else [ "$cerudend_ns_probe" = REFUSED ]; fi && cerudend_local_reboot=1 ;; `
  const clean =
    'CLEAN) [ "$cerudend_data_root_owned" = 1 ] && { cerudend_rfile_ready || { [ "$cerudend_flk" = flock ] && [ "$cerudend_is_local_fs" = 1 ] && [ -n "$cerudend_lboot" ] && [ "${cerudend_pb%:*}" = "${cerudend_lboot%:*}" ] && { [ "$cerudend_pb_st" = pre:flock ] || case "$cerudend_pm_mt" in [0-9]*) [ "$(($(date +%s) - cerudend_pm_mt))" -ge 300 ] ;; *) false ;; esac; }; }; } && cerudend_local_reboot=1 ;;'
  return `${linuxOnly}${clean}`
}
