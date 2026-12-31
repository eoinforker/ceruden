/** Journal durably before mutation so interrupted deploys can finish or recover. Release the fence only once the host is provably settled on one slot. */
import { describeCerudendLaunchCheck, CerudendLaunchBlockedError } from './cerudend-launch-blocked'
import { cerudendRemoteBaseDir } from '../install/cerudend-remote-windows-node'
import { randomUUID } from 'node:crypto'
import type { CerudendDeployOptions, CerudendDeployResult } from '../install/cerudend-remote-deploy'
import { withActivatedVersion } from './cerudend-activation-record'
import {
  readCerudendActivationRecord,
  writeCerudendActivationRecord
} from './cerudend-activation-record-store'
import { launchAndJudgeCerudendSlot } from './cerudend-candidate-launch-verdict'
import { recountLostInProcessCount } from './cerudend-update-plan'
import {
  asksCandidateForLiveDaemons,
  awaitsCandidateDaemonProbe,
  censusForLockedRecord,
  countedLockedRecord,
  cerudendUpdatePlanner,
  type CerudendUpdatePlan
} from './cerudend-activation-census'
import { runFencedStop } from './cerudend-fenced-stop'
import { CERUDEND_LOG_FILENAME } from '../install/cerudend-remote-host-support'
import {
  CERUDEND_SNAPSHOT_SPACE_INSUFFICIENT_CODE,
  cerudendSnapshotRoomRefusal
} from '../host-state/cerudend-snapshot-room'
import { cerudendSnapshotDirName } from '../host-state/cerudend-state-snapshot'
import { captureCerudendActivationSnapshot } from './cerudend-activation-snapshot-capture'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { computeLocalCerudendBuildHash } from '../install/cerudend-local-build-hash'
import { preflightCerudendCandidate } from './cerudend-candidate-preflight'
import type { CerudendActivationLockControl } from './cerudend-activation-lock'
import type { CerudendActivateTransaction } from './cerudend-activation-transaction'
import {
  createCerudendActivationTransaction,
  withCerudendActivationCandidateReady,
  withCerudendActivationIncumbentStopped,
  withCerudendActivationSnapshot
} from './cerudend-activation-transaction-transitions'
import { writeCerudendActivationTransaction } from './cerudend-activation-transaction-store'
import {
  execCerudendRemoteOr,
  withoutAbortSignal
} from '../install/cerudend-remote-runtime-control'
import {
  initialCerudendActivationAdmissionCommand,
  parseInitialCerudendActivationAdmission
} from './cerudend-initial-activation-admission'
import { cerudendSlotDir, type CerudendSlotIdentity } from './cerudend-recovery-slot'
import {
  resolveTransactionIncumbent,
  restartAfterSnapshotFailure,
  restoreAfterRejectedCandidate,
  stopTransactionIncumbent
} from './cerudend-transaction-incumbent'
import { withCerudendLogTail } from '../install/cerudend-remote-log-tail'
import { cerudendCandidateLaunchFailureCode } from '../../cerudend/diagnostics/cerudend-host-unavailable'
import { errorMessage } from '../../../shared/errors/error-message'

type Outcome = Extract<CerudendDeployResult, { outcome: 'installed-not-activated' }>

export const CERUDEND_ACTIVATION_POLICY_REFUSED_CODE = 'cerudend_activation_policy_refused'

export async function activateInstalledCerudend(
  options: CerudendDeployOptions & { localCerudendDir: string },
  fullVersion: string,
  remoteDir: string,
  lock: CerudendActivationLockControl
): Promise<CerudendDeployResult> {
  const now = options.now ?? ((): Date => new Date())
  const notActivated = (
    code: string,
    reason: string,
    extra: { startCheckFailed?: true; forceable?: true; liveTerminals?: number } = {}
  ): Outcome => ({ outcome: 'installed-not-activated', fullVersion, code, reason, ...extra })
  const deferred = (defer: Extract<CerudendUpdatePlan, { action: 'defer' }>): Outcome =>
    notActivated(defer.code, defer.reason, {
      ...(defer.forceable ? { forceable: true as const } : {}),
      ...(defer.liveTerminals !== undefined ? { liveTerminals: defer.liveTerminals } : {})
    })
  const record = await readCerudendActivationRecord(options)
  const planFor = cerudendUpdatePlanner(record, fullVersion, options.force)
  const census = censusForLockedRecord(options, record)
  let plan = planFor(census)
  if (plan.action === 'noop') {
    return { outcome: 'already-active', fullVersion }
  }
  const refusal = options.admitRecord?.(record, fullVersion)
  if (refusal) {
    return notActivated(CERUDEND_ACTIVATION_POLICY_REFUSED_CODE, refusal)
  }
  // Read the candidate's identity before any stop: a bundle without the Node launcher
  // (e.g. a standalone Bun build) must refuse here, while the incumbent still serves.
  let candidateBuildHash: string
  try {
    candidateBuildHash = computeLocalCerudendBuildHash(options.localCerudendDir)
  } catch (error) {
    return notActivated(
      'cerudend_candidate_identity_unreadable',
      `The ${fullVersion} bundle at ${options.localCerudendDir} has no readable launcher to prove ` +
        `which build a launch serves: ${errorMessage(error)} Nothing was stopped.`,
      { startCheckFailed: true }
    )
  }
  const asksCandidate = asksCandidateForLiveDaemons(census, options.force)
  if (plan.action === 'defer' && !awaitsCandidateDaemonProbe(census, plan, asksCandidate)) {
    return deferred(plan)
  }
  const preflight = await preflightCerudendCandidate(
    { ...options, remoteInstallDir: remoteDir, fullVersion },
    asksCandidate
  )
  if ('failure' in preflight) {
    return notActivated(preflight.code, preflight.failure, { startCheckFailed: true })
  }
  const { hostDaemonProtocols } = preflight
  plan = planFor(census, hostDaemonProtocols)
  if (plan.action === 'defer') {
    return deferred(plan)
  }

  // Proven not running and unstartable (#52171): it is never relaunched here, so its hash is not needed.
  let leaveStopped = census.incumbentStopped === true
  let incumbent: CerudendSlotIdentity | null = null
  if (record.active) {
    const resolved = await resolveTransactionIncumbent(options, record.active, leaveStopped)
    if ('unverified' in resolved) {
      return notActivated(
        'cerudend_incumbent_identity_unverifiable',
        `The active cerudend ${record.active} build identity could not be verified before ` +
          `stopping it: ${resolved.unverified} Nothing was stopped.`
      )
    }
    incumbent = resolved
  } else {
    const admission = parseInitialCerudendActivationAdmission(
      await execCerudendRemoteOr(
        options,
        initialCerudendActivationAdmissionCommand(
          options.host,
          options.userDataDir,
          remoteDir,
          options.nodePath
        )
      )
    )
    if (admission.decision === 'defer') {
      return notActivated(admission.code, admission.reason)
    }
  }

  // Scan snapshot room before recount so slow scans cannot outdate stop admission.
  const roomless = await cerudendSnapshotRoomRefusal(options, record, fullVersion)
  if (roomless) {
    return notActivated(CERUDEND_SNAPSHOT_SPACE_INSUFFICIENT_CODE, roomless)
  }

  const startedAt = now()
  let transaction: CerudendActivateTransaction = createCerudendActivationTransaction({
    transactionId: randomUUID(),
    candidateVersion: fullVersion,
    appVersion: options.appVersion,
    recordBefore: record,
    snapshotDirName: cerudendSnapshotDirName(fullVersion, startedAt.getTime()),
    now: startedAt
  })
  const beginMutating = (): void => {
    lock.retainOnError()
    // After mutation starts, cancellation would strand a stopped host; finish or roll back.
    options = withoutAbortSignal(options)
  }
  if (incumbent) {
    // Recount immediately before stop; the initial census may predate a long upload.
    const fenced = await runFencedStop({
      recountCensus: () =>
        countedLockedRecord(options, record)
          ? options.recountCensus()
          : Promise.reject(new Error('not the incumbent this update counted')),
      releaseIncumbentAdmission: options.releaseIncumbentAdmission,
      now: () => now().getTime(),
      refuse: (recounted) => {
        const plan =
          recountLostInProcessCount(census, recounted) ?? planFor(recounted, hostDaemonProtocols)
        return plan.action === 'defer' ? deferred(plan) : null
      },
      prepare: () => writeCerudendActivationTransaction(options, transaction),
      stale: () =>
        notActivated(
          'cerudend_update_terminal_census_unavailable',
          'The terminal count went stale before the current server could be stopped, so nothing ' +
            'was stopped. Ceruden will try the update again.'
        ),
      stop: () => {
        beginMutating()
        // A stop that signalled a live process proves the incumbent was serving after all.
        return stopTransactionIncumbent(
          options,
          incumbent,
          lock,
          () => {
            leaveStopped = false
          },
          remoteDir
        )
      },
      stopMayHaveBeenSent: (unstopped) => unstopped === null || unstopped.stopMayBeUnderway
    })
    if ('refused' in fenced) {
      return fenced.refused
    }
    if (fenced.stopped) {
      return notActivated(
        'cerudend_outgoing_stop_incomplete',
        `${fenced.stopped.reason} No snapshot was taken and the candidate was not started. Ceruden ` +
          'requires matching runtime readiness before signaling an incumbent and confirmed exit ' +
          'before snapshotting.'
      )
    }
  } else {
    await writeCerudendActivationTransaction(options, transaction)
    beginMutating()
  }
  transaction = withCerudendActivationIncumbentStopped(transaction, now())
  await writeCerudendActivationTransaction(options, transaction)

  const captured = await captureCerudendActivationSnapshot(options, transaction, record)
  if (captured.state === 'failed') {
    const { reason } = captured
    const restarted = incumbent
      ? ` The incumbent was stopped before snapshotting; ${await restartAfterSnapshotFailure(options, incumbent, lock, leaveStopped)}`
      : ''
    throw new Error(
      `Could not snapshot ${options.userDataDir} before activating ${fullVersion}` +
        `${reason ? `: ${reason}` : ''}. Ceruden's persisted state carries no schema version, so ` +
        'without a snapshot a rollback has no way back. Refusing to activate. Fix what stops ' +
        `the copy (often a full disk or quota on ${cerudendRemoteBaseDir(options.host, options.remoteHome)}), ` +
        `then reconnect.${restarted}`
    )
  }
  const { snapshot } = captured
  transaction = withCerudendActivationSnapshot(transaction, captured.state, now())
  await writeCerudendActivationTransaction(options, transaction)

  const { verdict, launchError, launchOwnership, launchSpawnedPid } =
    await launchAndJudgeCerudendSlot(options, {
      remoteInstallDir: remoteDir,
      fullVersion,
      buildHash: candidateBuildHash
    })
  if (verdict.decision === 'reject') {
    const [code, reason] =
      launchError === undefined
        ? [verdict.code, verdict.reason]
        : [
            cerudendCandidateLaunchFailureCode(launchError),
            // A guard refusal says which check refused; its connect-again advice is for launches.
            launchError instanceof CerudendLaunchBlockedError
              ? `The candidate did not start because ${describeCerudendLaunchCheck(launchError.reason)} (launch check ${launchError.reason}).`
              : `The candidate failed while starting: ${errorMessage(launchError)}`
          ]
    const restored = await restoreAfterRejectedCandidate(options, lock, {
      launchedDir: cerudendSlotDir(options, transaction.candidateVersion),
      launchedVersion: transaction.candidateVersion,
      transactionStartedAt: transaction.startedAt,
      incumbent,
      restoreState: transaction.snapshot,
      leaveIncumbentStopped: leaveStopped,
      launchOwnership,
      launchSpawnedPid
    })
    const located =
      `${reason} Candidate stderr is at ` +
      `${joinRemotePath(options.host, remoteDir, CERUDEND_LOG_FILENAME)}. ${restored}`
    return notActivated(code, await withCerudendLogTail(options, remoteDir, located), {
      startCheckFailed: true
    })
  }

  const recordAfter = withActivatedVersion(record, fullVersion, snapshot, now(), options.appVersion)
  transaction = withCerudendActivationCandidateReady(transaction, recordAfter, now())
  await writeCerudendActivationTransaction(options, transaction)
  await writeCerudendActivationRecord(options, recordAfter)
  return { outcome: 'installed-and-activated', fullVersion, verdict }
}
