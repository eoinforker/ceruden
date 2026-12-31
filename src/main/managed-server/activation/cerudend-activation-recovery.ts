// Reconcile interrupted transactions to the recorded slot and state; retain the fence whenever ownership remains unproven.
import type { ServeReadiness } from '../../server/serve-readiness'
import {
  cerudendActivationTransactionRoot,
  planCerudendTransactionRecovery,
  type CerudendActivationTransaction
} from './cerudend-activation-transaction'
import { readCerudendActivationTransaction } from './cerudend-activation-transaction-store'
import {
  readCerudendActivationRecord,
  writeCerudendActivationRecord
} from './cerudend-activation-record-store'
import {
  cerudendActivationFenceExists,
  withStaleCerudendActivationRecoveryLock
} from './cerudend-activation-lock'
import { RemoteInstallLockBusyError } from '../install/remote-install-lock'
import {
  dataRootOwnerAdmission,
  ensureCerudendSlotServing,
  cerudendSlotDir,
  resolveCerudendSlotIdentity
} from './cerudend-recovery-slot'
import { reconcileCerudendDecommission } from '../lifecycle/cerudend-decommission-recovery'
import { recoverFencedCerudendStop } from '../lifecycle/cerudend-decommission-stop'
import {
  recoverCerudendIncumbent,
  type CerudendIncumbentRecoveryOptions
} from './cerudend-incumbent-recovery'
import type { CerudendManagedRefusal } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import { resumeInterruptedCerudendCandidate } from './cerudend-interrupted-candidate-resume'
import { errorMessage } from '../../../shared/errors/error-message'
import { isCerudendLaunchFailure } from './cerudend-launch-failure'
import {
  clearCerudendActivationFailure,
  lastCerudendActivationFailure
} from './cerudend-activation-failure-note'
import {
  CERUDEND_RECOVERY_LAUNCH_BLOCKED_CODE,
  endCerudendLaunchBlockStreak,
  CerudendLaunchBlockedError,
  cerudendLaunchBlockStreakKey,
  retryCerudendLaunchBlock,
  cerudendLaunchBlockedReason
} from './cerudend-launch-blocked'

export type CerudendActivationRecoveryResult =
  | { outcome: 'none' }
  | { outcome: 'pending'; code: string; reason: string }
  | {
      outcome: 'recovered'
      resolution: 'committed' | 'restored-incumbent'
      activeVersion: string | null
      readiness: ServeReadiness | null
    }
  /** A launch failure behind an unverifiable refusal still ended a run. */
  | (CerudendManagedRefusal & {
      launchFailure?: Error
      /** The slot guard's refusal, so callers' retry ladders read its verdict instead of retrying it. */
      launchBlocked?: CerudendLaunchBlockedError
    })

type CerudendActivationRecoveryOptions = CerudendIncumbentRecoveryOptions

export const CERUDEND_RECOVERY_UNVERIFIABLE_CODE = 'cerudend_recovery_unverifiable'

/** Both pre-fence answers, read moments ago on this connect; they only skip the same two reads. */
export type CerudendActivationIdlePreRead = { transactionAbsent: boolean; fenceOpen: boolean }

export async function recoverInterruptedCerudendActivation(
  options: CerudendActivationRecoveryOptions,
  preRead?: CerudendActivationIdlePreRead
): Promise<CerudendActivationRecoveryResult> {
  const result = await recoverOnce(options, preRead)
  // Only a finished recovery is a settled start. 'none' precedes every launch, so ending the streak
  // there would keep a refusal that never clears looking self-clearing forever; pending and other
  // unverifiable answers leave the host as fenced as before. A ready launch ends it on its own.
  if (result.outcome === 'recovered') {
    endCerudendLaunchBlockStreak(launchBlockStreakKey(options))
  }
  return result
}

/** The same streak the relaunch's own refusals count on (launchCerudendAndAwaitReadiness). */
function launchBlockStreakKey(options: CerudendActivationRecoveryOptions): string {
  return cerudendLaunchBlockStreakKey(
    options.conn,
    cerudendActivationTransactionRoot(options.host, options.remoteHome)
  )
}

async function recoverOnce(
  options: CerudendActivationRecoveryOptions,
  preRead?: CerudendActivationIdlePreRead
): Promise<CerudendActivationRecoveryResult> {
  if (preRead?.transactionAbsent && preRead.fenceOpen) {
    return { outcome: 'none' }
  }
  try {
    if (
      !(await readCerudendActivationTransaction(options)) &&
      !(await cerudendActivationFenceExists(options))
    ) {
      return { outcome: 'none' }
    }
    return await withStaleCerudendActivationRecoveryLock(options, async (lock) => {
      const transaction = await readCerudendActivationTransaction(options)
      if (!transaction) {
        // Interrupted release can remove the journal before the fence; finishing release is enough.
        return { outcome: 'none' }
      }
      const result = await reconcileCerudendTransaction(options, transaction)
      if (result.outcome !== 'recovered') {
        lock.retain()
      } else {
        clearCerudendActivationFailure(options)
      }
      return result
    })
  } catch (error) {
    if (error instanceof RemoteInstallLockBusyError) {
      // The fence may be the one this desktop's failed run left: its cause is the real error.
      const lastFailure = lastCerudendActivationFailure(options)
      const failed = lastFailure
        ? `The last activation from this desktop failed: ${lastFailure} `
        : ''
      return {
        outcome: 'pending',
        code: 'cerudend_recovery_transaction_still_fresh',
        reason: `The activation fence is held by a run that may still be working. ${failed}Retry after the install lock recovery window.`
      }
    }
    const blocked = cerudendLaunchBlockedReason(error)
    if (blocked !== null) {
      // Retried unverifiable work would hit the same refusal on every connect; surface a lasting one,
      // and a self-clearing one once it repeats, so no caller retries it silently without end.
      // The relaunch already counted its refusal; a raw one (no such path today) counts here.
      const retry =
        error instanceof CerudendLaunchBlockedError
          ? error.retry
          : retryCerudendLaunchBlock(launchBlockStreakKey(options), blocked, options.host.os)
      const launchBlocked = new CerudendLaunchBlockedError(blocked, retry, {
        cause: error,
        context: 'recovery',
        os: options.host.os
      })
      return {
        outcome: 'refused',
        verdict: 'unverifiable',
        code: retry ? CERUDEND_RECOVERY_UNVERIFIABLE_CODE : CERUDEND_RECOVERY_LAUNCH_BLOCKED_CODE,
        reason: launchBlocked.message,
        launchBlocked
      }
    }
    return {
      outcome: 'refused',
      verdict: 'unverifiable',
      code: CERUDEND_RECOVERY_UNVERIFIABLE_CODE,
      reason:
        `The interrupted activation could not be reconciled safely: ${errorMessage(error)} ` +
        'The host remains fenced.',
      ...(isCerudendLaunchFailure(error) ? { launchFailure: error } : {})
    }
  }
}

/** Requires a held fence; unverifiable steps throw to preserve it. */
async function reconcileCerudendTransaction(
  options: CerudendActivationRecoveryOptions,
  transaction: CerudendActivationTransaction
): Promise<CerudendActivationRecoveryResult> {
  // Whatever the journal decides next, the child of the lost supervisor must not keep the profile.
  const candidateStop =
    transaction.operation === 'activate' && transaction.candidateProcess
      ? await options.stopForegroundCandidate?.(transaction.candidateProcess)
      : undefined
  const plan = planCerudendTransactionRecovery(
    transaction,
    await readCerudendActivationRecord(options)
  )
  if (plan.action === 'refuse') {
    return { outcome: 'refused', verdict: 'unverifiable', code: plan.code, reason: plan.reason }
  }
  if (plan.action === 'undo' && transaction.operation === 'rollback' && transaction.stopRequest) {
    const stop = await recoverFencedCerudendStop(options, transaction.stopRequest)
    if (stop.state === 'unsettled') {
      return {
        outcome: 'refused',
        verdict: stop.verdict,
        code: 'cerudend_recovery_rollback_stop_unsettled',
        reason: stop.reason
      }
    }
    // Recovery resumes the incumbent without applying the older snapshot.
    if (options.skipIncumbentLaunch) {
      return {
        outcome: 'recovered',
        resolution: 'restored-incumbent',
        activeVersion: transaction.incumbentVersion,
        readiness: null
      }
    }
    return reconcileCerudendDecommission(options, {
      action: 'keep-serving',
      version: transaction.incumbentVersion
    })
  }
  if (
    plan.action === 'confirm-decommissioned' ||
    plan.action === 'resume-stop' ||
    plan.action === 'keep-serving'
  ) {
    return reconcileCerudendDecommission(options, plan)
  }
  if (plan.action === 'stabilize-committed' || plan.action === 'finish-commit') {
    const activeVersion = plan.action === 'finish-commit' ? plan.record.active : plan.activeVersion
    if (!activeVersion) {
      throw new Error('The committed activation record has no active version.')
    }
    if (candidateStop && candidateStop !== 'exited') {
      // The undo path proves ownership when it quiesces; a committed slot must not be started on less.
      const owner = await dataRootOwnerAdmission(options, cerudendSlotDir(options, activeVersion))
      if (owner.decision !== 'proceed') {
        return {
          outcome: 'refused',
          verdict: 'unverifiable',
          code: owner.code,
          reason:
            `The committed server ${activeVersion} was not started: its journaled process could ` +
            `not be confirmed stopped (${candidateStop}) and the profile still has an owner. ${owner.reason}`
        }
      }
    }
    if (plan.action === 'finish-commit') {
      await writeCerudendActivationRecord(options, plan.record)
    }
    return {
      outcome: 'recovered',
      resolution: 'committed',
      activeVersion,
      readiness: options.skipIncumbentLaunch
        ? null
        : await ensureCerudendSlotServing(
            options,
            await resolveCerudendSlotIdentity(options, activeVersion)
          )
    }
  }
  let launchFailure: Error | undefined
  if (
    !options.skipIncumbentLaunch &&
    transaction.operation === 'activate' &&
    plan.launchedVersion
  ) {
    const readiness = await resumeInterruptedCerudendCandidate(options, transaction)
    if (readiness && 'outcome' in readiness) {
      return readiness
    }
    if (readiness && 'launchFailure' in readiness) {
      launchFailure = readiness.launchFailure
    } else if (readiness) {
      return {
        outcome: 'recovered',
        resolution: 'committed',
        activeVersion: transaction.candidateVersion,
        readiness
      }
    }
  }
  const fallbackIncumbent = await options.fallbackIncumbent?.(transaction.recordBefore)
  const recovery = await recoverCerudendIncumbent(options, {
    transactionStartedAt: transaction.startedAt,
    launchedVersion: plan.launchedVersion,
    incumbent:
      fallbackIncumbent ??
      (plan.activeVersion ? await resolveCerudendSlotIdentity(options, plan.activeVersion) : null),
    restoreState: plan.restoreState,
    launchedFromState: plan.launchedFromState,
    candidateProcess:
      transaction.operation === 'activate' ? transaction.candidateProcess : undefined
  })
  return recovery.outcome === 'refused'
    ? { ...recovery, ...(launchFailure ? { launchFailure } : {}) }
    : {
        outcome: 'recovered',
        resolution: 'restored-incumbent',
        activeVersion: fallbackIncumbent ? null : plan.activeVersion,
        readiness: recovery.readiness
      }
}
