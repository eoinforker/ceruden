/** Retry live fences later, clear abandoned bare fences, and require recovery for interrupted journaled state. */
import {
  cerudendActivationFenceExists,
  withStaleCerudendActivationRecoveryLock,
  type CerudendActivationLockOptions
} from './cerudend-activation-lock'
import { readCerudendActivationTransaction } from './cerudend-activation-transaction-store'
import { cerudendActivationFenceLockDir } from './cerudend-activation-transaction'
import { isRelayInstallLockStale } from '../install/remote-install-lock'
import { findExitedOwnLockToken } from './cerudend-exited-own-lock'
import { cerudendRemoteBaseDir } from '../install/cerudend-remote-windows-node'

export const CERUDEND_ACTIVATION_FENCE_BUSY_CODE = 'cerudend_activation_fence_busy'
const CERUDEND_ACTIVATION_RECOVERY_REQUIRED_CODE = 'cerudend_activation_recovery_required'

type CerudendActivationFenceRefusal = {
  code: string
  reason: string
  /** Bare stale fence cleared; the caller may retry immediately. */
  cleared?: true
}

export async function cerudendActivationFenceRefusal(
  options: CerudendActivationLockOptions,
  attempt: string
): Promise<CerudendActivationFenceRefusal> {
  const lockDir = cerudendActivationFenceLockDir(options.host, options.remoteHome)
  const journal = (await readCerudendActivationTransaction(options).catch(() => null)) !== null
  const baseDir = cerudendRemoteBaseDir(options.host, options.remoteHome)
  const stale =
    (await findExitedOwnLockToken(options, lockDir, { baseDir, guardsStateMutation: true })) !==
      null || (await isRelayInstallLockStale(options.conn, lockDir, options.host))
  if (stale && !journal && (await clearAbandonedFence(options))) {
    return {
      code: CERUDEND_ACTIVATION_FENCE_BUSY_CODE,
      reason: `An abandoned fence held this host and was cleared; the ${attempt} is retried.`,
      cleared: true
    }
  }
  const stuck =
    stale || (journal && !(await cerudendActivationFenceExists(options).catch(() => true)))
  return stuck
    ? {
        code: CERUDEND_ACTIVATION_RECOVERY_REQUIRED_CODE,
        reason: `An interrupted update or stop holds this host, so the ${attempt} did not start. Recover it first.`
      }
    : {
        code: CERUDEND_ACTIVATION_FENCE_BUSY_CODE,
        reason: `Another run is changing this host’s Ceruden server, so the ${attempt} did not start. It is retried on a later connect.`
      }
}

/** Drop a stale fence only after rechecking under takeover that no journal appeared. */
async function clearAbandonedFence(options: CerudendActivationLockOptions): Promise<boolean> {
  try {
    return await withStaleCerudendActivationRecoveryLock(options, async (lock) => {
      if (await readCerudendActivationTransaction(options)) {
        lock.retain()
        return false
      }
      return true
    })
  } catch {
    // Failed takeover leaves the fence intact for normal refusal classification.
    return false
  }
}
