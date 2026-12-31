import {
  cancelManagedCerudendStop,
  forgetManagedCerudendEnvironment,
  forgetRedundantManagedCerudendEnvironment,
  stopManagedCerudendEnvironment
} from '../../../managed-server/lifecycle/cerudend-runtime-decommission'
import { getManagedCerudendRuntimeStatus } from '../../../managed-server/lifecycle/cerudend-runtime-status'
import { recoverManagedCerudendEnvironment } from '../../../managed-server/lifecycle/cerudend-managed-recovery'
import { rollbackManagedCerudendEnvironment } from '../../../managed-server/lifecycle/cerudend-managed-rollback'
import { updateManagedCerudendEnvironment } from '../../../managed-server/lifecycle/cerudend-runtime-maintenance'
import { getCerudendSshDeployment } from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import { resolveEnvironment } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import type {
  CerudendManagedRestartResult,
  CerudendManagedStaleLockReclaimRequest,
  CerudendManagedStaleLockReclaimResult
} from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import { restartManagedCerudendEnvironment } from '../../../managed-server/lifecycle/cerudend-managed-launch-session'
import { forgetManagedCerudendAutomaticFailures } from '../../../managed-server/lifecycle/cerudend-managed-loaded-state'
import { runManagedCerudendStaleLockReclaim } from '../../../managed-server/lifecycle/cerudend-managed-stale-lock-reclaim'
import { clearLaunchSessionNote } from './runtime-environment-managed-tunnel'
import { forgetLaunchSessionVerdict } from '../../ssh/ssh-host-launch-session-note'
import {
  liftUserHoldsForServerAction,
  resumeRuntimeEnvironmentStatus
} from '../../ssh/ssh-host-user-disconnect'
import { releaseUnlinkedHostTransport } from '../../ssh/ssh-session-teardown'
import { forgetWslHostEnvironment } from '../../wsl/wsl-host-forget'
import type { ManagedServerActions } from '../../../runtime/hosts/management/managed-server-actions-registry'
import {
  retireRemovedRuntimeEnvironment,
  type RemovedServerStore
} from '../catalog/runtime-environment-removal-cleanup'

export type ManagedCerudendActionOptions = {
  getUserDataPath: () => string
  getActiveEnvironmentId: () => string | null | undefined
  invalidateTransport: (environmentId: string) => Promise<void> | void
  clearHostServerNotes: (sshTargetId: string, environmentId: string) => void
  clearHostServerStatus: (sshTargetId: string) => void
  store: RemovedServerStore
}

export function createManagedCerudendActions(
  options: ManagedCerudendActionOptions
): ManagedServerActions {
  const userDataPath = options.getUserDataPath
  const unlinkPolicy = {
    isActiveEnvironment: (environmentId: string) =>
      options.getActiveEnvironmentId() === environmentId,
    retireLocalState: (environmentId: string) =>
      retireRemovedRuntimeEnvironment(
        environmentId,
        options.invalidateTransport,
        options.store,
        userDataPath()
      ),
    releaseHostTransport: releaseUnlinkedHostTransport
  }
  return {
    status: (selector, options) =>
      getManagedCerudendRuntimeStatus(userDataPath(), selector, undefined, options),
    update: (selector, force, pastLiveTerminals, endInProcessTerminals) =>
      asExplicitServerAction(userDataPath(), selector, async () => {
        const result = await updateManagedCerudendEnvironment(userDataPath(), {
          selector,
          force,
          ...(pastLiveTerminals ? { pastLiveTerminals } : {}),
          ...(endInProcessTerminals === true ? { endInProcessTerminals } : {})
        })
        if (result.outcome === 'updated') {
          await options.invalidateTransport(result.environment.id)
        }
        if (result.outcome !== 'deferred') {
          const targetId = getCerudendSshDeployment(result.environment)?.sshTargetId
          if (targetId) {
            options.clearHostServerNotes(targetId, result.environment.id)
          }
        }
        return result
      }),
    rollback: (selector) =>
      asExplicitServerAction(userDataPath(), selector, async () => {
        const result = await rollbackManagedCerudendEnvironment(userDataPath(), { selector })
        if (result.outcome === 'rolled-back') {
          await options.invalidateTransport(result.environment.id)
        }
        return result
      }),
    recover: (selector, acceptChangedState) =>
      asExplicitServerAction(userDataPath(), selector, async () => {
        const result = await recoverManagedCerudendEnvironment(userDataPath(), {
          selector,
          acceptChangedState: acceptChangedState === true
        })
        if (result.outcome === 'recovered' && result.activeVersion) {
          await options.invalidateTransport(result.environment.id)
        }
        return result
      }),
    stop: async (selector) => {
      const result = await stopManagedCerudendEnvironment(
        userDataPath(),
        { selector },
        unlinkPolicy
      )
      if (result.outcome === 'unlinked') {
        options.clearHostServerStatus(result.sshTargetId)
      }
      return result
    },
    cancelStop: async (selector) => await cancelManagedCerudendStop(userDataPath(), { selector }),
    forget: async (selector) => {
      const wslHost = await forgetWslHostEnvironment(userDataPath(), selector, unlinkPolicy)
      if (wslHost) {
        return wslHost
      }
      const result = await forgetManagedCerudendEnvironment(
        userDataPath(),
        { selector },
        unlinkPolicy
      )
      if (result.outcome === 'forgotten' && result.sshTargetId) {
        options.clearHostServerStatus(result.sshTargetId)
      }
      return result
    },
    forgetRedundant: async (selector) => {
      const result = await forgetRedundantManagedCerudendEnvironment(
        userDataPath(),
        { selector },
        unlinkPolicy
      )
      if (result.outcome === 'forgotten' && result.sshTargetId) {
        options.clearHostServerStatus(result.sshTargetId)
      }
      return result
    }
  }
}

export async function restartManagedCerudend(
  options: ManagedCerudendActionOptions,
  selector: string
): Promise<CerudendManagedRestartResult> {
  return asExplicitServerAction(options.getUserDataPath(), selector, async () => {
    const result = await restartManagedCerudendEnvironment(options.getUserDataPath(), selector)
    if (result.outcome === 'restarted') {
      await reconnectRestartedManagedCerudend(options, result.environmentId)
    }
    return result
  })
}

export async function reclaimManagedCerudendStaleLock(
  options: ManagedCerudendActionOptions,
  selector: string,
  request: CerudendManagedStaleLockReclaimRequest
): Promise<CerudendManagedStaleLockReclaimResult> {
  const result = await runManagedCerudendStaleLockReclaim(
    options.getUserDataPath(),
    selector,
    request
  )
  // Reconnect also replaces stale-lock feedback when no process had started.
  if (result.status === 'reclaimed') {
    await reconnectRestartedManagedCerudend(options, result.environmentId)
  }
  return result
}

async function reconnectRestartedManagedCerudend(
  options: ManagedCerudendActionOptions,
  environmentId: string
): Promise<void> {
  await options.invalidateTransport(environmentId)
  const environment = await resolveEnvironment(options.getUserDataPath(), environmentId)
  const targetId = getCerudendSshDeployment(environment)?.sshTargetId
  if (targetId) {
    options.clearHostServerNotes(targetId, environmentId)
    forgetLaunchSessionVerdict(targetId)
    clearLaunchSessionNote(targetId, environmentId)
  }
}

/** A user's Update, Rollback, Recover or Restart is a Connect: it re-arms automatic starts and lifts a Disconnect. */
async function asExplicitServerAction<T>(
  userDataPath: string,
  selector: string,
  action: () => Promise<T>
): Promise<T> {
  let lifted: string[] = []
  try {
    const environment = await resolveEnvironment(userDataPath, selector)
    forgetManagedCerudendAutomaticFailures(userDataPath, environment.id)
    lifted = await liftUserHoldsForServerAction(environment)
  } catch {
    // An unknown selector fails in the action itself with its own error.
  }
  try {
    // `action` includes its transport invalidation, so resumed status never probes the old transport.
    return await action()
  } finally {
    await resumeLiftedStatus(lifted)
  }
}

async function resumeLiftedStatus(environmentIds: readonly string[]): Promise<void> {
  try {
    await resumeRuntimeEnvironmentStatus(environmentIds)
  } catch (error) {
    // A server removed during the action has no status to resume; keep the action's own result.
    console.warn('[managed-cerudend] Could not resume status after an explicit action:', error)
  }
}
