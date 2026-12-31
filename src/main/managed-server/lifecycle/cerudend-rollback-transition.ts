import { cerudendRemoteBaseDir } from '../install/cerudend-remote-windows-node'
import { randomUUID } from 'node:crypto'
import type {
  CerudendRollbackOptions,
  CerudendRollbackResult
} from '../install/cerudend-remote-rollback'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import { withRolledBackVersion } from '../activation/cerudend-activation-record'
import { writeCerudendActivationRecord } from '../activation/cerudend-activation-record-store'
import { launchAndJudgeCerudendSlot } from '../activation/cerudend-candidate-launch-verdict'
import { assessCerudendRollback } from './cerudend-rollback-safety'
import { CERUDEND_LOG_FILENAME } from '../install/cerudend-remote-host-support'
import {
  captureCerudendStateSnapshotCommand,
  cerudendRollbackRescueDirName,
  parseCerudendSnapshotCapture,
  parseCerudendSnapshotPresence,
  parseCerudendSnapshotRestore,
  probeCerudendStateSnapshotCommand,
  restoreCerudendStateSnapshotCommand
} from '../host-state/cerudend-state-snapshot'
import {
  newestStateMtimeCommand,
  parseNewestStateMtimeSeconds
} from '../host-state/cerudend-state-newest-mtime'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import type { CerudendActivationLockControl } from '../activation/cerudend-activation-lock'
import {
  rollbackStartingState,
  type CerudendRollbackTransaction
} from '../activation/cerudend-activation-transaction'
import {
  createCerudendRollbackTransaction,
  withCerudendRollbackPhase,
  withCerudendRollbackRescue
} from '../activation/cerudend-activation-transaction-transitions'
import { writeCerudendActivationTransaction } from '../activation/cerudend-activation-transaction-store'
import {
  ROLLBACK_STALE_COUNT,
  rollbackLiveChatRefusal,
  rollbackRecountRefusal
} from './cerudend-rollback-admission'
import { createCerudendManagedStopRequest } from './cerudend-managed-remote-stop'
import { runFencedStop } from '../activation/cerudend-fenced-stop'
import {
  execCerudendRemoteOr,
  withoutAbortSignal
} from '../install/cerudend-remote-runtime-control'
import { execCerudendStateMutationOr } from '../host-state/cerudend-state-mutation-exec'
import {
  cerudendSlotDir,
  resolveCerudendSlotIdentity,
  type CerudendSlotIdentity
} from '../activation/cerudend-recovery-slot'
import { cerudendSnapshotPath } from '../activation/cerudend-incumbent-recovery'
import {
  putTransactionIncumbentBack,
  restoreAfterRejectedCandidate
} from '../activation/cerudend-transaction-incumbent'
import {
  readCerudendRollbackBarrierTarget,
  rollbackBarrierRefusal,
  stopIncumbentBehindTerminalBarrier
} from './cerudend-rollback-terminal-barrier'
import { withCerudendLogTail } from '../install/cerudend-remote-log-tail'
import { errorMessage } from '../../../shared/errors/error-message'

async function stateWritesSinceActivation(
  options: CerudendRollbackOptions
): Promise<boolean | null> {
  const activatedAtSeconds = Math.floor(Date.parse(options.record.activatedAt ?? '') / 1000)
  if (!Number.isFinite(activatedAtSeconds)) {
    return null
  }
  const newest = parseNewestStateMtimeSeconds(
    await execCerudendRemoteOr(
      options,
      newestStateMtimeCommand(
        options.host,
        options.userDataDir,
        cerudendRemoteBaseDir(options.host, options.remoteHome)
      )
    )
  )
  return newest === null ? null : newest >= activatedAtSeconds
}

export async function rollbackCerudendLocked(
  options: CerudendRollbackOptions,
  lock: CerudendActivationLockControl
): Promise<CerudendRollbackResult> {
  const liveChats = rollbackLiveChatRefusal(options.census)
  if (liveChats) {
    return liveChats
  }
  const now = options.now ?? ((): Date => new Date())
  const snapshot = options.record.snapshot
  const presence = snapshot
    ? parseCerudendSnapshotPresence(
        await execCerudendRemoteOr(
          options,
          probeCerudendStateSnapshotCommand(
            options.host,
            cerudendSnapshotPath(options, snapshot.dirName),
            cerudendRemoteBaseDir(options.host, options.remoteHome)
          )
        )
      )
    : 'absent'
  const safety = assessCerudendRollback({
    record: options.record,
    snapshotPresent: presence === 'unverifiable' ? null : presence === 'present',
    census: options.census,
    targetDaemonProtocol: options.targetDaemonProtocol,
    stateWritesSinceActivation: await stateWritesSinceActivation(options)
  })
  if (safety.safety === 'unsafe') {
    return { outcome: 'refused', code: safety.code, reason: safety.reason }
  }
  if (!snapshot || !options.record.active) {
    return {
      outcome: 'refused',
      code: 'cerudend_rollback_no_active',
      reason: 'No cerudend version is active on this host, so there is nothing to roll back from.'
    }
  }
  let incumbent: CerudendSlotIdentity
  try {
    incumbent = await resolveCerudendSlotIdentity(options, options.record.active)
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    return {
      outcome: 'refused',
      code: 'cerudend_rollback_active_identity_unverifiable',
      reason: `The active cerudend identity could not be verified: ${errorMessage(error)} Nothing was changed.`
    }
  }

  const barrierTarget = await readCerudendRollbackBarrierTarget(options, incumbent.version)
  if (barrierTarget.state === 'refused') {
    return { outcome: 'refused', code: barrierTarget.code, reason: barrierTarget.reason }
  }
  const startedAt = now()
  let transaction: CerudendRollbackTransaction = createCerudendRollbackTransaction({
    transactionId: randomUUID(),
    incumbentVersion: incumbent.version,
    targetVersion: safety.target,
    recordBefore: options.record,
    recordAfter: withRolledBackVersion(options.record, startedAt),
    rescueDirName: cerudendRollbackRescueDirName(incumbent.version, startedAt.getTime()),
    now: startedAt
  })
  const fenced = await runFencedStop({
    admissionFenceId: barrierTarget.fencedManagedStop ? transaction.transactionId : undefined,
    recountCensus: options.recountCensus,
    releaseIncumbentAdmission: options.releaseIncumbentAdmission,
    now: () => now().getTime(),
    refuse: (census) => rollbackRecountRefusal(census, barrierTarget.fencedManagedStop),
    prepare: (deadline) => {
      if (deadline !== undefined) {
        lock.retainOnError()
        transaction = {
          ...transaction,
          stopRequest: createCerudendManagedStopRequest(
            barrierTarget.context,
            transaction.transactionId,
            deadline
          )
        }
      }
      return writeCerudendActivationTransaction(options, transaction)
    },
    stale: () => ROLLBACK_STALE_COUNT,
    stop: (stillFenced) => {
      lock.retainOnError()
      // Cancellation after mutation could strand a stopped host; finish or recover instead.
      options = withoutAbortSignal(options)
      // Pre-lock census can go stale; the fenced stop supplies the terminal-safety proof.
      return stopIncumbentBehindTerminalBarrier(
        options,
        transaction.stopRequest ??
          createCerudendManagedStopRequest(barrierTarget.context, transaction.transactionId),
        stillFenced
      )
    },
    // Withdrawn stops leave the incumbent serving and needing admission reopened.
    stopMayHaveBeenSent: (barrier) => barrier.state !== 'withdrawn'
  })
  if ('refused' in fenced) {
    return fenced.refused
  }
  const blocked = rollbackBarrierRefusal(fenced.stopped)
  if (blocked) {
    if (blocked.retainFence) {
      lock.retain()
    }
    const recovered = blocked.restartIncumbent
      ? ` ${await putIncumbentBack(options, lock, transaction, incumbent)}`
      : ''
    return { outcome: blocked.outcome, code: blocked.code, reason: blocked.reason + recovered }
  }
  transaction = withCerudendRollbackPhase(transaction, 'incumbent-stopped', now())
  await writeCerudendActivationTransaction(options, transaction)

  const rescue = parseCerudendSnapshotCapture(
    await execCerudendStateMutationOr(
      options,
      captureCerudendStateSnapshotCommand(
        options.host,
        options.userDataDir,
        cerudendSnapshotPath(options, transaction.rescue.dirName),
        cerudendRemoteBaseDir(options.host, options.remoteHome)
      )
    )
  )
  if (rescue === 'failed') {
    const recovered = await putIncumbentBack(options, lock, transaction, incumbent)
    return {
      outcome: 'failed',
      code: 'cerudend_rollback_rescue_snapshot_failed',
      reason:
        'The current state could not be preserved in a rescue snapshot, so the data root was ' +
        `not replaced. ${recovered}`
    }
  }
  transaction = withCerudendRollbackRescue(transaction, rescue, now())
  await writeCerudendActivationTransaction(options, transaction)

  // Restore before launching: older builds must never load newer state.
  const restored = parseCerudendSnapshotRestore(
    await execCerudendStateMutationOr(
      options,
      restoreCerudendStateSnapshotCommand(
        options.host,
        options.userDataDir,
        cerudendSnapshotPath(options, snapshot.dirName),
        cerudendRemoteBaseDir(options.host, options.remoteHome)
      )
    )
  )
  if (restored !== 'restored') {
    const recovered = await putIncumbentBack(options, lock, transaction, incumbent)
    return {
      outcome: 'failed',
      code: 'cerudend_rollback_restore_failed',
      reason: `The pre-activation snapshot could not be restored (${restored}). ${recovered}`
    }
  }
  transaction = withCerudendRollbackPhase(transaction, 'rollback-state-restored', now())
  await writeCerudendActivationTransaction(options, transaction)

  const targetDir = cerudendSlotDir(options, safety.target)
  const { verdict, launchError, launchOwnership, launchSpawnedPid } =
    await launchAndJudgeCerudendSlot(options, {
      remoteInstallDir: targetDir,
      fullVersion: safety.target,
      buildHash: options.targetBuildHash
    })
  if (verdict.decision === 'reject') {
    const reason =
      launchError === undefined
        ? verdict.reason
        : `It failed while starting: ${errorMessage(launchError)}`
    const recovered = await restoreAfterRejectedCandidate(options, lock, {
      launchedDir: targetDir,
      launchedVersion: safety.target,
      transactionStartedAt: transaction.startedAt,
      incumbent,
      restoreState: rescueVerdict(transaction),
      launchedFromState: rollbackStartingState(transaction),
      launchOwnership,
      launchSpawnedPid
    })
    return {
      outcome: 'failed',
      code: launchError === undefined ? verdict.code : 'cerudend_rollback_target_launch_failed',
      reason: await withCerudendLogTail(
        options,
        targetDir,
        `The rollback target ${safety.target} did not come up healthy: ${reason} ${recovered} ` +
          `Its stderr is at ${joinRemotePath(options.host, targetDir, CERUDEND_LOG_FILENAME)}.`
      )
    }
  }

  // Until target readiness is proven, active must still identify the recoverable incumbent.
  transaction = withCerudendRollbackPhase(transaction, 'target-ready', now())
  await writeCerudendActivationTransaction(options, transaction)
  await writeCerudendActivationRecord(options, transaction.recordAfter)
  return {
    outcome: 'rolled-back',
    target: safety.target,
    discarded: safety.safety === 'lossy' ? safety.discards : [],
    verdict
  }
}

type RestoreState = Parameters<typeof putTransactionIncumbentBack>[2]['restoreState']

function rescueVerdict(transaction: CerudendRollbackTransaction): RestoreState {
  return transaction.rescue.state === 'pending' ? null : transaction.rescue
}

async function putIncumbentBack(
  options: CerudendRollbackOptions,
  lock: CerudendActivationLockControl,
  transaction: CerudendRollbackTransaction,
  incumbent: CerudendSlotIdentity
): Promise<string> {
  const failure = await putTransactionIncumbentBack(options, lock, {
    transactionStartedAt: transaction.startedAt,
    launchedVersion: null,
    incumbent,
    restoreState: rescueVerdict(transaction)
  })
  return failure ?? `cerudend ${incumbent.version} was restored and is serving again.`
}
