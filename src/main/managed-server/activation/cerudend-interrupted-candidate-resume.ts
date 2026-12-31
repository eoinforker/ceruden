/** Resume through the original readiness gate before undoing: the candidate may already serve changed state, and stopping it could require operator consent before anything can serve again. */
import type { ServeReadiness } from '../../server/serve-readiness'
import { withActivatedVersion } from './cerudend-activation-record'
import { writeCerudendActivationRecord } from './cerudend-activation-record-store'
import type { CerudendActivateTransaction } from './cerudend-activation-transaction'
import { writeCerudendActivationTransaction } from './cerudend-activation-transaction-store'
import { withCerudendActivationCandidateReady } from './cerudend-activation-transaction-transitions'
import { CerudendActiveReadinessError } from './cerudend-active-readiness'
import { cerudendLivenessProvenExited } from '../install/cerudend-remote-launch'
import {
  CERUDEND_RECOVERY_CHANGED_STATE_CODE,
  type CerudendManagedRefusal
} from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import {
  ensureCerudendSlotServing,
  cerudendSlotDir,
  resolveCerudendSlotIdentity,
  slotLiveness
} from './cerudend-recovery-slot'
import type { CerudendIncumbentRecoveryOptions } from './cerudend-incumbent-recovery'
import { isCerudendLaunchFailure } from './cerudend-launch-failure'

/** Under the held fence, return null (or the candidate's launch failure) for undo; a refusal leaves the host untouched for an operator. */
export async function resumeInterruptedCerudendCandidate(
  options: CerudendIncumbentRecoveryOptions,
  transaction: CerudendActivateTransaction
): Promise<ServeReadiness | CerudendManagedRefusal | { launchFailure: Error } | null> {
  const snapshotState = transaction.snapshot.state
  const incumbent = transaction.recordBefore.active
  if (
    transaction.phase !== 'snapshot-captured' ||
    snapshotState === 'pending' ||
    // A serving incumbent holds the port and instance lock; undo keeps it.
    (incumbent !== null &&
      !cerudendLivenessProvenExited(
        await slotLiveness(options, cerudendSlotDir(options, incumbent))
      ))
  ) {
    return null
  }
  const candidate = await resolveCerudendSlotIdentity(options, transaction.candidateVersion)
  const candidateLiveness = await slotLiveness(options, candidate.remoteDir)
  // Old journals lack candidate app version, so commit would drop downgrade protection; undo a possibly serving candidate only with consent.
  if (transaction.candidateAppVersion === undefined) {
    if (cerudendLivenessProvenExited(candidateLiveness) || options.acceptChangedState) {
      return null
    }
    if (candidateLiveness === 'UNKNOWN') {
      throw new Error(`Could not tell whether cerudend ${transaction.candidateVersion} is running.`)
    }
    return {
      outcome: 'refused',
      verdict: 'live',
      code: CERUDEND_RECOVERY_CHANGED_STATE_CODE,
      reason:
        `An older Ceruden left version ${transaction.candidateVersion} running without finishing ` +
        'its update, and did not record which app started it, so it was neither committed nor ' +
        'stopped. Recover to stop it, restore the prelaunch snapshot and restart the previous ' +
        'build; what it changed is discarded.'
    }
  }
  // Undo must rule out an unprovable candidate before starting another slot.
  if (candidateLiveness === 'UNKNOWN') {
    return null
  }
  let readiness: ServeReadiness
  try {
    readiness = await ensureCerudendSlotServing(options, candidate)
  } catch (error) {
    // Only candidate evidence permits undo; unanswered hosts retain the fence.
    if (error instanceof CerudendActiveReadinessError && error.verdict !== 'unverifiable') {
      // Undo still follows; the failed candidate launch is a failed run all the same.
      return isCerudendLaunchFailure(error) ? { launchFailure: error } : null
    }
    throw error
  }
  const now = new Date()
  const recordAfter = withActivatedVersion(
    transaction.recordBefore,
    transaction.candidateVersion,
    snapshotState === 'captured'
      ? {
          dirName: transaction.snapshot.dirName,
          takenBeforeVersion: transaction.candidateVersion,
          readableByVersion: incumbent,
          takenAt: transaction.startedAt
        }
      : null,
    now,
    transaction.candidateAppVersion ?? undefined
  )
  await writeCerudendActivationTransaction(
    options,
    withCerudendActivationCandidateReady(transaction, recordAfter, now)
  )
  await writeCerudendActivationRecord(options, recordAfter)
  return readiness
}
