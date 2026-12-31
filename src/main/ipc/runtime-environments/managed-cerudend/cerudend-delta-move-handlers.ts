import { ipcMain } from 'electron'
/** IPC for a host an older build changed after conversion: move its newer projects, or keep the server's. */
import type { IpcHandleRegistrar } from '../../lazy-ipc-handle-group'
import type {
  CerudendDeltaMovePreview,
  CerudendDeltaMoveResult
} from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import { listEnvironments } from '../../../../shared/remote-runtime/host-store/runtime-environment-store'
import { requireManagedCerudendInfrastructure } from '../../../managed-server/lifecycle/cerudend-managed-runtime-context'
import { ensureCerudendManagedTunnel } from '../../../managed-server/lifecycle/cerudend-managed-tunnel'
import {
  keepCerudendServerVersion,
  runCerudendDeltaMove
} from '../../../managed-server/migration/cutover/cerudend-migration-delta-move'
import { planCerudendDeltaMove } from '../../../managed-server/migration/cutover/cerudend-migration-delta-plan'
import { censusHostRelayTerminalsFor } from '../../../ssh/legacy-relay/endpoints/ssh-host-relay-census-for-target'
import {
  cerudendMigrationDestinationFor,
  cerudendServerAutomationEnablerFor
} from '../../../managed-server/lifecycle/cerudend-runtime-conversion-wiring'
import { enableMovedCerudendAutomationsForTarget } from '../../../persistence/migrating-cerudend-catalog/retained-source/cerudend-migration-moved-automations'
import { requiredString } from './cerudend-runtime-lifecycle-handlers'
import { publishResolvedChangedHostStatus } from './runtime-environment-managed-tunnel'
import { runTargetLifecycle } from '../../ssh/ssh-target-lifecycle-queue'

export function registerCerudendDeltaMoveHandlers(
  getUserDataPath: () => string,
  ipc: IpcHandleRegistrar = ipcMain
): void {
  ipc.handle(
    'runtimeEnvironments:previewCerudendDeltaMove',
    (_event, args: { sshTargetId: string }): CerudendDeltaMovePreview => {
      const { store, target } = requireChangedHost(args)
      const plan = planCerudendDeltaMove(getUserDataPath(), store, target)
      const { sshTargetId, environmentId, added, notReflected, blockers } = plan
      return { sshTargetId, environmentId, added, notReflected, blockers }
    }
  )
  ipc.handle(
    'runtimeEnvironments:moveCerudendDelta',
    async (_event, args: { sshTargetId: string }): Promise<CerudendDeltaMoveResult> => {
      const userDataPath = getUserDataPath()
      const { store, claims, target } = requireChangedHost(args)
      const environment = (await listEnvironments(userDataPath)).find(
        (entry) => entry.id === target.cerudendFence?.environmentId
      )
      if (!environment) {
        throw new Error('This host’s Ceruden server is no longer registered.')
      }
      const result = await runCerudendDeltaMove({
        userDataPath,
        store,
        claims,
        target,
        environment,
        connectDestination: async () =>
          cerudendMigrationDestinationFor(
            await ensureCerudendManagedTunnel(userDataPath, environment.id)
          ),
        censusHost: censusHostRelayTerminalsFor(target),
        runTargetLifecycle
      })
      if (result.outcome === 'moved') {
        // Tunnel repair may have re-paired the server; read its current credentials.
        const paired = (await listEnvironments(userDataPath)).find(
          (entry) => entry.id === environment.id
        )
        const automationsLeftDisabled = await enableMovedCerudendAutomationsForTarget(
          userDataPath,
          target.id,
          cerudendServerAutomationEnablerFor(paired ?? environment)
        ).catch((error: unknown) => {
          console.warn('[ssh] Could not re-enable moved automations:', error)
          return 0
        })
        publishResolvedChangedHostStatus(target, environment.id, automationsLeftDisabled)
      }
      return result
    }
  )
  ipc.handle(
    'runtimeEnvironments:keepCerudendServerVersion',
    async (_event, args: { sshTargetId: string }): Promise<void> => {
      const { store, claims, target, environmentId } = requireChangedHost(args)
      await runTargetLifecycle(target.id, () =>
        keepCerudendServerVersion({ userDataPath: getUserDataPath(), store, claims, target })
      )
      publishResolvedChangedHostStatus(target, environmentId)
    }
  )
}

function requireChangedHost(args: { sshTargetId: string } | undefined) {
  const sshTargetId = requiredString(args?.sshTargetId, 'SSH target')
  const { targetStore, claims } = requireManagedCerudendInfrastructure()
  const store = targetStore.getCerudendMigrationSource()
  const target = store.getSshTarget(sshTargetId)
  if (!target?.cerudendFence?.sourceChangedAt) {
    throw new Error('This SSH host has no changes from an older Ceruden to resolve.')
  }
  return { store, claims, target, environmentId: target.cerudendFence.environmentId }
}
