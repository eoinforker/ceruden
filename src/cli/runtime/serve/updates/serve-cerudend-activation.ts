/** Cuts a supervised server over to a staged build under the activation journal, so any interruption ends on one proven slot. */
import { randomUUID } from 'node:crypto'
import type { ChildProcess } from 'node:child_process'
import type { ProcessSpec } from '@ceruden/process-host/process-spec'
import { errorMessage } from '../../../../shared/errors/error-message'
import { CERUDEND_STARTUP_READINESS_TIMEOUT_MS } from '../../../../shared/remote-runtime/cerudend-distribution/cerudend-profile-preflight'
import type { ServeCerudenAppArgs } from '../../../../shared/remote-runtime/serve-supervisor/cerudend-serve-argv'
import type { CerudendHostTransport } from '../../../../main/managed-server/install/cerudend-host-transport'
import {
  captureCerudendActivationSnapshot,
  computeRemoteInstallDir,
  createCerudendActivationTransaction,
  CERUDEND_INSTALL_MODEL,
  cerudendSnapshotDirName,
  readCerudendActivationRecordStrict,
  readCerudendCandidateProcess,
  resolveCerudendActivationReadinessTimeout,
  withCerudendActivationCandidateProcess,
  withCerudendActivationIncumbentStopped,
  withCerudendActivationLock,
  withCerudendActivationSnapshot,
  writeCerudendActivationTransaction
} from '../../../../main/managed-server/cerudend-serve-update-runtime'
import type { RemoteHostPlatform } from '../../../../main/ssh/remote-host/ssh-remote-platform'
import { cerudendServeProcessSpec } from '../startup/serve-cerudend-launch'
import { supervisedStopSignal } from '../supervision/serve-supervised-stop'
import {
  launchForegroundCandidate,
  type CandidateSupervisionHandoff
} from './serve-cerudend-candidate-launch'
import {
  commitActivatedCerudendSlot,
  resolveCutoverIncumbent,
  settleUnactivatedCerudendCandidate
} from './serve-cerudend-cutover-settlement'
import {
  claimPendingCerudendActivationIntent,
  consumePendingCerudendActivationIntent,
  refusePendingCerudendActivationIntent,
  type ServeChildExit
} from './serve-cerudend-pending-intent'
import { resolveCerudendSlotRuntime } from './serve-cerudend-pinned-runtime'
import {
  rememberSupervisorFenceTokens,
  reserveSupervisedProfileState,
  supervisedCerudendSlotOptions
} from './serve-cerudend-recovery-options'

/** A committed candidate that is still running, for ordinary supervision to adopt. */
export type RunningCerudendCandidate = {
  spec: ProcessSpec
  child: ChildProcess
  handoff: CandidateSupervisionHandoff
}

export type SupervisedCerudendCutoverResult =
  | { kind: 'none' }
  /** `running` is null when the child ended during the commit: boot the committed slot. */
  | { kind: 'activated'; running: RunningCerudendCandidate | null }
  /** State is proven as the incumbent left it: start the incumbent again. */
  | { kind: 'rolled-back' }
  | { kind: 'interrupted' }
  /** Fence, journal and snapshot are retained; nothing may be started against this profile. */
  | { kind: 'fenced'; reason: string }
  /** The journal decides at the next boot selection. */
  | { kind: 'unresolved'; reason: string }

export async function executeSupervisedCerudendCutover(options: {
  appRoot: string
  userDataPath: string
  args: ServeCerudenAppArgs
  baseEnv: NodeJS.ProcessEnv
  webClientRoot?: string
  speechRecognizerDir?: string
  appImagePath?: string
  /** How the server that may have requested the cutover ended. */
  exit: ServeChildExit
  conn: CerudendHostTransport
  host: RemoteHostPlatform
  spawnChild: (spec: ProcessSpec) => ChildProcess
  readinessTimeoutMs?: number
  log?: (line: string) => void
}): Promise<SupervisedCerudendCutoverResult> {
  const { userDataPath } = options
  const isStopped = (): boolean => supervisedStopSignal().aborted
  const claimed = await claimPendingCerudendActivationIntent({
    userDataPath,
    exit: options.exit,
    isStopped
  })
  if (claimed.kind !== 'intent') {
    return claimed
  }
  const { intent } = claimed
  const { candidateVersion } = intent
  const log = options.log ?? ((line: string) => process.stderr.write(`${line}\n`))
  const slotOpts = supervisedCerudendSlotOptions(options)
  rememberSupervisorFenceTokens(userDataPath)

  let running: RunningCerudendCandidate | null = null
  let reservation: ReturnType<typeof reserveSupervisedProfileState> | undefined
  const unreserve = (): void => void reservation?.release()
  const activated = (): SupervisedCerudendCutoverResult => ({ kind: 'activated', running })
  try {
    return await withCerudendActivationLock<SupervisedCerudendCutoverResult>(
      slotOpts,
      async (lock) => {
        const refuse = async (why: string): Promise<SupervisedCerudendCutoverResult> => {
          await refusePendingCerudendActivationIntent(userDataPath, intent, why)
          return { kind: 'rolled-back' }
        }
        const recordBefore = await readCerudendActivationRecordStrict(slotOpts)
        const candidateDir = computeRemoteInstallDir(
          CERUDEND_INSTALL_MODEL,
          userDataPath,
          candidateVersion
        )
        const runtime = await resolveCerudendSlotRuntime(options, candidateDir)
        if (!runtime) {
          return refuse(`candidate slot ${candidateVersion} is missing its runtime executable.`)
        }
        // Without a provable way back the incumbent is restarted rather than replaced.
        let resolved
        try {
          resolved = await resolveCutoverIncumbent({
            appRoot: options.appRoot,
            userDataPath,
            fromVersion: intent.fromVersion,
            recordBefore,
            slotOpts
          })
        } catch (error) {
          return refuse(`the build to return to could not be identified: ${errorMessage(error)}`)
        }
        const { incumbent, previousBase, effectiveRecordBefore } = resolved
        if (isStopped()) {
          await refuse('the server was stopped before the cutover.')
          return { kind: 'interrupted' }
        }

        const startedAt = new Date()
        let transaction = withCerudendActivationIncumbentStopped(
          createCerudendActivationTransaction({
            transactionId: randomUUID(),
            candidateVersion,
            appVersion: intent.candidateAppVersion,
            recordBefore,
            snapshotDirName: cerudendSnapshotDirName(candidateVersion, startedAt.getTime()),
            now: startedAt
          }),
          startedAt
        )
        // One write at a time, and settlement waits for the last: a late write must not outlive the fence.
        let journaling = Promise.resolve()
        const journal = (next: typeof transaction): Promise<void> => {
          transaction = next
          journaling = journaling.then(() => writeCerudendActivationTransaction(slotOpts, next))
          return journaling
        }
        await journal(transaction)
        lock.retainOnError()
        await consumePendingCerudendActivationIntent(userDataPath)

        // The identity write of a candidate that already ended must land before settlement drains the journal.
        let arming: Promise<void> | undefined
        const settle = async (
          why: string,
          launched: boolean,
          restoredResult: SupervisedCerudendCutoverResult
        ): Promise<SupervisedCerudendCutoverResult> => {
          await arming?.catch(() => undefined)
          await journaling.catch(() => undefined)
          unreserve()
          const settled = await settleUnactivatedCerudendCandidate({
            slotOpts,
            userDataPath,
            intent,
            transaction,
            incumbent,
            launched,
            lock,
            why
          })
          log(`[serve] Server update to ${intent.candidateAppVersion} was not applied: ${why}`)
          return settled.restored ? restoredResult : { kind: 'fenced', reason: settled.reason }
        }
        const rolledBack: SupervisedCerudendCutoverResult = { kind: 'rolled-back' }

        if (isStopped()) {
          return settle('the server was stopped before the cutover.', false, {
            kind: 'interrupted'
          })
        }
        // No other server is admitted from the snapshot until the candidate holds the profile lock.
        try {
          reservation = reserveSupervisedProfileState(userDataPath)
        } catch (error) {
          return settle(`the profile is in use: ${errorMessage(error)}`, false, rolledBack)
        }
        const captured = await captureCerudendActivationSnapshot(
          slotOpts,
          transaction,
          effectiveRecordBefore
        )
        if (captured.state === 'failed') {
          const detail = captured.reason ? `: ${captured.reason}` : ''
          return settle(`profile state could not be snapshotted${detail}.`, false, rolledBack)
        }
        await journal(withCerudendActivationSnapshot(transaction, captured.state, new Date()))
        if (isStopped()) {
          return settle('the server was stopped during the cutover.', false, {
            kind: 'interrupted'
          })
        }

        const spec = cerudendServeProcessSpec(
          {
            kind: 'cerudend',
            runtime: runtime.runtime,
            // Node slots boot through the launcher (digest-verified); standalone Bun slots run their embedded server directly.
            entry: runtime.launcherEntry,
            version: candidateVersion
          },
          options.args,
          userDataPath,
          options.baseEnv,
          options.webClientRoot,
          options.speechRecognizerDir,
          options.appImagePath,
          { candidateTransactionId: transaction.transactionId }
        )
        log(
          `[serve] Starting candidate server ${intent.candidateAppVersion} (${candidateVersion}).`
        )
        let commit: Promise<void> | undefined
        const judged = await launchForegroundCandidate({
          spec,
          transactionId: transaction.transactionId,
          spawnChild: options.spawnChild,
          expected: { buildHash: intent.buildHash, fullVersion: candidateVersion },
          timeoutMs: resolveCerudendActivationReadinessTimeout(
            options.readinessTimeoutMs,
            CERUDEND_STARTUP_READINESS_TIMEOUT_MS
          ),
          // Journaled before the child may take the profile, so recovery can stop exactly this process.
          beforeArm: (child) =>
            (arming = (async () => {
              const candidateProcess =
                child.pid === undefined ? null : await readCerudendCandidateProcess(child.pid)
              if (!candidateProcess) {
                throw new Error('the candidate process could not be identified.')
              }
              await journal(
                withCerudendActivationCandidateProcess(transaction, candidateProcess, new Date())
              )
              reservation?.releaseOnceOwnedBy(candidateProcess)
            })()),
          commit: () =>
            (commit = journaling.then(() =>
              commitActivatedCerudendSlot({
                slotOpts,
                userDataPath,
                intent,
                recordBefore: effectiveRecordBefore,
                snapshot: captured.snapshot,
                transaction,
                previousBase
              })
            ))
        })
        if (judged.outcome === 'activated') {
          running = { spec, child: judged.child, handoff: judged.handoff }
          log(`[serve] Activated server ${intent.candidateAppVersion} (${candidateVersion}).`)
          return activated()
        }
        if (commit) {
          // Once a commit write began, only the journal can say which slot owns the profile.
          const committed = await commit.then(
            () => true,
            () => false
          )
          if (committed) {
            return isStopped() ? { kind: 'interrupted' } : activated()
          }
          lock.retain()
          return {
            kind: 'unresolved',
            reason: `The commit of server ${candidateVersion} did not finish; the activation journal decides at the next start.`
          }
        }
        return judged.outcome === 'rejected'
          ? settle(judged.reason, true, rolledBack)
          : settle('the server was stopped during the cutover.', true, { kind: 'interrupted' })
      },
      () => ({ kind: 'unresolved', reason: 'Another run holds the activation fence.' })
    )
  } catch (error) {
    // A committed, running candidate stays adopted even if releasing its fence failed.
    if (running) {
      return activated()
    }
    const reason = `The cutover to server ${candidateVersion} stopped early: ${errorMessage(error)}`
    log(`[serve] ${reason}`)
    return { kind: 'unresolved', reason }
  } finally {
    unreserve()
  }
}
