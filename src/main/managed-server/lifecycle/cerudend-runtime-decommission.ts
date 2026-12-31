// Keep claims, tunnels and registration until the host proves server exit.
import type {
  CerudendManagedCancelStopResult,
  CerudendManagedForgetResult,
  CerudendManagedStopResult
} from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import type { CerudendDaemonRetirementVerdict } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stop-request'
import { removeManagedCerudendEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-managed-cerudend-store'
import { listEnvironments } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import { findManagedSshTwin } from '../../../shared/remote-runtime/host-catalog/runtime-environment-host-key-match'
import type {
  KnownRuntimeEnvironment,
  CerudendSshDeploymentLink
} from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import { recoverInterruptedCerudendActivation } from '../activation/cerudend-activation-recovery'
import { withStaleCerudendActivationRecoveryLock } from '../activation/cerudend-activation-lock'
import { readCerudendActivationTransaction } from '../activation/cerudend-activation-transaction-store'
import { reconcileCerudendDecommission } from './cerudend-decommission-recovery'
import { cancelRemoteCerudendManagedStop } from './cerudend-managed-remote-stop'
import {
  managedCerudendSlot,
  requireManagedCerudendInfrastructure,
  resolveLinkedCerudendContext
} from './cerudend-managed-runtime-context'
import { closeCerudendManagedTunnel, ensureCerudendManagedTunnel } from './cerudend-managed-tunnel'
import { clearManagedCerudendUpdateDeferral } from './cerudend-managed-update-deferrals'
import { removeCerudendMigrationJournalsForDestination } from '../../persistence/migrating-cerudend-catalog/cutover-journals/cerudend-migration-cutover-journal'
import { decommissionRemoteCerudend } from '../install/cerudend-remote-decommission'
import { withManagedCerudendLifecycle } from './cerudend-managed-lifecycle'
import { collectManagedTerminalCensus } from './cerudend-terminal-census-client'
import { RemoteInstallLockBusyError } from '../install/remote-install-lock'

type ManagedCerudendStopPolicy = {
  isActiveEnvironment: (environmentId: string) => boolean
  retireLocalState: (environmentId: string) => Promise<void> | void
  /** Runs inside the host's lifecycle, so a Connect queued behind the unlink still wins. */
  releaseHostTransport: (sshTargetId: string) => Promise<void>
}

type Refusal = Extract<CerudendManagedStopResult, { outcome: 'refused' }>
type Stopped = { version: string | null; retirement: CerudendDaemonRetirementVerdict | null }

function refuse(verdict: Refusal['verdict'], code: string, reason: string): Refusal {
  return { outcome: 'refused', verdict, code, reason }
}

export async function stopManagedCerudendEnvironment(
  userDataPath: string,
  args: { selector: string; signal?: AbortSignal },
  policy: ManagedCerudendStopPolicy
): Promise<CerudendManagedStopResult> {
  return await withManagedCerudendLifecycle(userDataPath, args.selector, async (managed) => {
    const { environment, deployment } = managed
    if (policy.isActiveEnvironment(environment.id)) {
      return refuse(
        'live',
        'cerudend_stop_active_environment',
        'This server is the default host for new projects. Make another host the default in Remote Ceruden servers settings before stopping it.'
      )
    }
    const stopped = await stopRemote(userDataPath, environment, deployment, args.signal)
    if ('outcome' in stopped) {
      return stopped
    }
    await unlinkEnvironmentLocally(userDataPath, environment, deployment, policy)
    return {
      outcome: 'unlinked',
      verdict: 'exited',
      environmentId: environment.id,
      sshTargetId: deployment.sshTargetId,
      stoppedVersion: stopped.version,
      retirement: stopped.retirement
    }
  })
}

/** Forget local state without assuming host exit; later connects may relink a still-running server. */
export async function forgetManagedCerudendEnvironment(
  userDataPath: string,
  args: { selector: string },
  policy: ManagedCerudendStopPolicy
): Promise<CerudendManagedForgetResult> {
  return await withManagedCerudendLifecycle(userDataPath, args.selector, (managed) =>
    forgetLinkedEnvironment(userDataPath, managed, policy)
  )
}

/** Forget one of two saved entries for one managed server; the other keeps managing it, so the host is not contacted. */
export async function forgetRedundantManagedCerudendEnvironment(
  userDataPath: string,
  args: { selector: string },
  policy: ManagedCerudendStopPolicy
): Promise<CerudendManagedForgetResult> {
  return await withManagedCerudendLifecycle(userDataPath, args.selector, async (managed) => {
    // Checked in the queue and unlinked in the same tick, so two Removes cannot each count the other as the twin.
    if (!findManagedSshTwin(await listEnvironments(userDataPath), managed.environment)) {
      return refuse(
        'live',
        'cerudend_forget_no_managed_twin',
        'No other saved entry manages this server anymore, so removing this one would leave it unmanaged. Stop it instead.'
      )
    }
    return forgetLinkedEnvironment(userDataPath, managed, policy)
  })
}

async function forgetLinkedEnvironment(
  userDataPath: string,
  {
    environment,
    deployment
  }: { environment: KnownRuntimeEnvironment; deployment: CerudendSshDeploymentLink },
  policy: ManagedCerudendStopPolicy
): Promise<CerudendManagedForgetResult> {
  if (policy.isActiveEnvironment(environment.id)) {
    return refuse(
      'live',
      'cerudend_forget_active_environment',
      'This server is the default host for new projects. Make another host the default in Remote Ceruden servers settings before forgetting it.'
    )
  }
  await unlinkEnvironmentLocally(userDataPath, environment, deployment, policy)
  return {
    outcome: 'forgotten',
    verdict: 'unverifiable',
    environmentId: environment.id,
    sshTargetId: deployment.sshTargetId
  }
}

async function stopRemote(
  userDataPath: string,
  environment: KnownRuntimeEnvironment,
  deployment: CerudendSshDeploymentLink,
  signal?: AbortSignal,
  retried = false
): Promise<Stopped | Refusal> {
  const context = await resolveLinkedCerudendContext(environment, deployment, signal)
  const slot = managedCerudendSlot(context, deployment.remotePort, signal)
  const transaction = await readCerudendActivationTransaction(slot)
  if (transaction?.operation === 'decommission') {
    // Resume the exact interrupted stop from its journal.
    const recovered = await recoverInterruptedCerudendActivation(slot)
    if (recovered.outcome === 'recovered' && recovered.activeVersion === null) {
      return { version: transaction.activeVersion, retirement: null }
    }
    if (recovered.outcome === 'refused') {
      return refuse(recovered.verdict, recovered.code, recovered.reason)
    }
    if (recovered.outcome === 'pending') {
      return refuse('unverifiable', recovered.code, recovered.reason)
    }
    // Another run may settle recovery first; restart from its resulting record.
    if (recovered.outcome === 'none') {
      return retried
        ? refuse(
            'unverifiable',
            'cerudend_stop_journal_changed',
            'Another run on this server changed its stop while this one waited. Refresh and retry.'
          )
        : stopRemote(userDataPath, environment, deployment, signal, true)
    }
    return refuse(
      'live',
      'cerudend_stop_withdrawn',
      'The interrupted stop was withdrawn and the server keeps serving. Stop it again.'
    )
  }
  if (transaction) {
    return refuse(
      'unverifiable',
      'cerudend_activation_recovery_required',
      'An earlier update on this server was interrupted. Recover it before stopping.'
    )
  }
  const record = context.activationRecord
  if (!record.active) {
    return { version: null, retirement: null }
  }
  const census = await collectManagedTerminalCensus(userDataPath, environment, record)
  const result = await decommissionRemoteCerudend({
    ...slot,
    record,
    census,
    fencedCensus: (options) =>
      collectManagedTerminalCensus(userDataPath, environment, record, undefined, options)
  })
  if (result.outcome === 'refused') {
    return refuse(result.verdict, result.code, result.reason)
  }
  return { version: result.version, retirement: result.retirement }
}

async function unlinkEnvironmentLocally(
  userDataPath: string,
  environment: KnownRuntimeEnvironment,
  deployment: CerudendSshDeploymentLink,
  policy: ManagedCerudendStopPolicy
): Promise<void> {
  // Remove registration before releasing claims so crashes leave a resumable hidden target.
  await removeManagedCerudendEnvironment(userDataPath, environment.id)
  await policy.retireLocalState(environment.id)
  await closeCerudendManagedTunnel(environment.id)
  const { claims } = requireManagedCerudendInfrastructure()
  claims.releaseForUserRemoval(deployment.sshTargetId, environment.id)
  clearManagedCerudendUpdateDeferral(environment.id)
  await claims.flush()
  // Clear journals after the fence; stale leftovers are recoverable on later conversion.
  removeCerudendMigrationJournalsForDestination(
    userDataPath,
    deployment.sshTargetId,
    environment.id
  )
  // No server serves the host now, and an unserved host never stays connected.
  await policy.releaseHostTransport(deployment.sshTargetId)
}

export async function cancelManagedCerudendStop(
  userDataPath: string,
  args: { selector: string; signal?: AbortSignal }
): Promise<CerudendManagedCancelStopResult> {
  return await withManagedCerudendLifecycle(userDataPath, args.selector, async (managed) => {
    const { environment, deployment } = managed
    const context = await resolveLinkedCerudendContext(environment, deployment, args.signal)
    const slot = managedCerudendSlot(context, deployment.remotePort, args.signal)
    let result: CerudendManagedCancelStopResult
    try {
      result = await withStaleCerudendActivationRecoveryLock(slot, async (lock) => {
        const transaction = await readCerudendActivationTransaction(slot)
        if (transaction?.operation !== 'decommission') {
          if (transaction) {
            lock.retain()
          }
          return { outcome: 'none' }
        }
        if (transaction.phase === 'process-exited') {
          lock.retain()
          return { outcome: 'already-stopped' }
        }
        if (transaction.request) {
          const cancellation = await cancelRemoteCerudendManagedStop(slot, transaction.request)
          if (cancellation.outcome !== 'canceled') {
            lock.retain()
            return {
              outcome: 'refused',
              verdict: 'live',
              code: 'cerudend_stop_already_dispatched',
              reason:
                'cerudend already acted on the stop and is shutting down; it cannot be canceled.'
            }
          }
        }
        const kept = await reconcileCerudendDecommission(slot, {
          action: 'keep-serving',
          version: transaction.activeVersion
        })
        if (kept.outcome !== 'recovered' || !kept.activeVersion) {
          lock.retain()
          return {
            outcome: 'refused',
            verdict: 'unverifiable',
            code: 'cerudend_stop_cancel_unverifiable',
            reason: 'The stop was withdrawn but the server could not be shown to be serving.'
          }
        }
        return { outcome: 'canceled', activeVersion: kept.activeVersion }
      })
    } catch (error) {
      if (error instanceof RemoteInstallLockBusyError) {
        return {
          outcome: 'refused',
          verdict: 'unverifiable',
          code: 'cerudend_stop_still_running',
          reason: 'A stop on this server may still be running. Retry after it settles.'
        }
      }
      throw error
    }
    if (result.outcome === 'canceled') {
      await ensureCerudendManagedTunnel(userDataPath, environment.id)
    }
    return result
  })
}
