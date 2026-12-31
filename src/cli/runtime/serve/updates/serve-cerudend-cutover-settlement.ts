/** Ends a cutover on one proven slot. */
import type { CerudendPendingActivationIntent } from '../../../../shared/remote-runtime/serve-supervisor/cerudend-supervised-update-handoff'
import type { CerudendActivationLockControl } from '../../../../main/managed-server/activation/cerudend-activation-lock'
import type {
  CerudendActivationRecord,
  CerudendBaseIdentity,
  CerudendStateSnapshot
} from '../../../../main/managed-server/activation/cerudend-activation-record'
import type { CerudendActivateTransaction } from '../../../../main/managed-server/activation/cerudend-activation-transaction'
import type {
  CerudendSlotIdentity,
  CerudendSlotOptions
} from '../../../../main/managed-server/activation/cerudend-recovery-slot'
import {
  putTransactionIncumbentBack,
  readRemoteCerudendBuildHash,
  resolveCerudendSlotIdentity,
  withActivatedVersion,
  withCerudendActivationCandidateReady,
  writeCerudendActivationRecord,
  writeCerudendActivationTransaction
} from '../../../../main/managed-server/cerudend-serve-update-runtime'
import { baseOutranksActiveSlot } from './serve-cerudend-slot-selection'
import { readSupervisedCerudendBase } from './serve-cerudend-supervised-base'
import { supervisedCerudendRecoveryOptions } from './serve-cerudend-recovery-options'
import {
  clearCerudendUpdateFailureNotice,
  writeCerudendUpdateFailureNotice
} from './serve-cerudend-pending-intent'

/** Identifies the build to return to on rollback, matching boot selection when a newer base build outranks the record. */
export async function resolveCutoverIncumbent(options: {
  appRoot: string
  userDataPath: string
  fromVersion: string
  recordBefore: CerudendActivationRecord
  slotOpts: CerudendSlotOptions
}): Promise<{
  incumbent: CerudendSlotIdentity
  previousBase?: CerudendBaseIdentity
  effectiveRecordBefore: CerudendActivationRecord
}> {
  const { recordBefore, slotOpts } = options
  const base = await readSupervisedCerudendBase(options.appRoot, options.userDataPath)
  const incumbentIsBase = !recordBefore.active || baseOutranksActiveSlot(base, recordBefore)
  const recorded = incumbentIsBase ? base?.appVersion : recordBefore.activeAppVersion
  if (recorded !== options.fromVersion) {
    throw new Error(
      `server ${options.fromVersion} asked for the update, but the profile records ${recorded ?? 'no build'}.`
    )
  }
  if (!incumbentIsBase && recordBefore.active) {
    return {
      incumbent: await resolveCerudendSlotIdentity(slotOpts, recordBefore.active),
      effectiveRecordBefore: recordBefore
    }
  }
  if (!base) {
    throw new Error('the base build is missing.')
  }
  const { cerudendVersion, dir: remoteDir } = await base.build()
  const buildHash = await readRemoteCerudendBuildHash(slotOpts, remoteDir)
  return {
    incumbent: { version: cerudendVersion, remoteDir, buildHash },
    previousBase: { cerudendVersion, buildHash },
    effectiveRecordBefore: { ...recordBefore, active: null, activeAppVersion: undefined }
  }
}

/** Journal first, then the record: a crash between the two is finished by recovery, never undone. */
export async function commitActivatedCerudendSlot(options: {
  slotOpts: CerudendSlotOptions
  userDataPath: string
  intent: CerudendPendingActivationIntent
  recordBefore: CerudendActivationRecord
  snapshot: CerudendStateSnapshot | null
  transaction: CerudendActivateTransaction
  /** The base build a first cutover replaces; boot rollback returns to it only against this identity. */
  previousBase: CerudendBaseIdentity | undefined
}): Promise<void> {
  const now = new Date()
  const recordAfter = withActivatedVersion(
    options.recordBefore,
    options.intent.candidateVersion,
    options.snapshot,
    now,
    options.intent.candidateAppVersion,
    options.previousBase
  )
  await writeCerudendActivationTransaction(
    options.slotOpts,
    withCerudendActivationCandidateReady(options.transaction, recordAfter, now)
  )
  await writeCerudendActivationRecord(options.slotOpts, recordAfter)
  // A notice from an earlier attempt at this version would contradict the commit.
  await clearCerudendUpdateFailureNotice(options.userDataPath).catch(() => undefined)
}

/**
 * The candidate never committed, so the snapshot is put back over anything it wrote, under the
 * profile's exclusive admission. If another owner is live or the restore cannot be done, fence,
 * journal and snapshot stay and nothing is started.
 */
export async function settleUnactivatedCerudendCandidate(options: {
  slotOpts: CerudendSlotOptions
  userDataPath: string
  intent: CerudendPendingActivationIntent
  transaction: CerudendActivateTransaction
  incumbent: CerudendSlotIdentity
  /** False while the candidate was never spawned, so there is no state to compare. */
  launched: boolean
  lock: CerudendActivationLockControl
  why: string
}): Promise<{ restored: true } | { restored: false; reason: string }> {
  const { intent, transaction } = options
  const failure = await putTransactionIncumbentBack(
    supervisedCerudendRecoveryOptions({ ...options.slotOpts, userDataPath: options.userDataPath }),
    options.lock,
    {
      transactionStartedAt: transaction.startedAt,
      launchedVersion: options.launched ? intent.candidateVersion : null,
      incumbent: options.incumbent,
      restoreState: options.launched ? transaction.snapshot : null,
      candidateProcess: transaction.candidateProcess
    },
    // This run saw only its own child exit; whether anything else owns the profile is probed afresh.
    false
  )
  const reason = failure
    ? `Update to ${intent.candidateAppVersion} failed (${options.why}) and candidate slot ` +
      `${intent.candidateVersion} is stopped, but the previous build was not restored: ${failure} ` +
      `The activation fence, journal and snapshot ${transaction.snapshot.dirName} are retained.`
    : `Update to ${intent.candidateAppVersion} failed and was rolled back to ${intent.fromVersion}: ${options.why}`
  await writeCerudendUpdateFailureNotice(options.userDataPath, intent.candidateAppVersion, reason)
  return failure ? { restored: false, reason } : { restored: true }
}
