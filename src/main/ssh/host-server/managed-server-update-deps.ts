import { getAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import type { ManagedServerUpdateDeps } from './managed-server-update-check'
import { requireManagedCerudendTargetStore } from '../../managed-server/lifecycle/cerudend-managed-runtime-context'
import {
  cerudendUpdateFailedThisLaunch,
  recordCerudendUpdateFailedThisLaunch
} from '../../managed-server/lifecycle/cerudend-managed-update-failure-memory'

export function managedServerUpdateDeps(userDataPath: string): ManagedServerUpdateDeps {
  const registry = requireManagedCerudendTargetStore()
  const appVersion = getAppEnvironment().getVersion()
  return {
    // Only managed cerudend hosts update; keep the deploy/install stack out of eager main.
    autoUpdate: async (environmentId, options) => {
      const { autoUpdateManagedCerudendEnvironment } =
        await import('../../managed-server/lifecycle/cerudend-managed-auto-update')
      return await autoUpdateManagedCerudendEnvironment(userDataPath, {
        environmentId,
        appVersion,
        ...options
      })
    },
    // Re-read the store: caller snapshots may predate an overlapping check's failure.
    recordedUpdateFailure: (target) => {
      const failure = (registry.getTarget(target.id) ?? target).managedServerUpdateFailure
      return failure?.appVersion === appVersion ? failure.reason : null
    },
    // Only attempted failures suppress retry; keep launch-only state out of peer-published SshTarget.
    failedThisLaunch: (target) => cerudendUpdateFailedThisLaunch({ kind: 'ssh', id: target.id }),
    recordUpdateFailure: (target, reason) => {
      recordCerudendUpdateFailedThisLaunch(
        { kind: 'ssh', id: target.id },
        { code: 'cerudend_update_failed', reason }
      )
      registry.updateTarget(target.id, { managedServerUpdateFailure: { reason, appVersion } })
    },
    clearUpdateFailure: (target) => {
      registry.updateTarget(target.id, { managedServerUpdateFailure: undefined })
    }
  }
}
