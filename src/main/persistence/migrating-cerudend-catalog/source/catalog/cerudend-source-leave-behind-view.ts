// Offer "Move anyway" only when a consent-free preview shows it clears the blockers.
import type { StoreRuntimeState } from '../../../loading-store/store-runtime-state'
import { collectCerudendMigrationUntransferredDependencyCensus } from '../sessions/cerudend-source-dependency-census'
import { collectCerudendMigrationSourceDormantState } from '../dormancy/cerudend-source-dormant-state'
import type { CerudendMigrationDeltaView } from './cerudend-source-delta-view'

export function createCerudendMigrationLeaveBehindView(
  runtime: Pick<StoreRuntimeState, 'state' | 'terminalScrollbackSnapshotStorage'>,
  targetId: string
): CerudendMigrationDeltaView {
  // Read-only collectors make a shallow copy sufficient.
  const state = {
    ...runtime.state,
    sshTargets: runtime.state.sshTargets.map((target) =>
      target.id === targetId
        ? { ...target, managedServerLeaveBehind: { confirmedAt: new Date(0).toISOString() } }
        : target
    )
  }
  const storage = runtime.terminalScrollbackSnapshotStorage
  return {
    getRepos: () => state.repos,
    getFolderWorkspaces: () => state.folderWorkspaces,
    getProjectGroups: () => state.projectGroups,
    collectCerudendMigrationSourceDormantState: (source, catalog, destinationEnvironmentId) =>
      collectCerudendMigrationSourceDormantState(
        state,
        source,
        catalog,
        storage,
        destinationEnvironmentId
      ).payload,
    inspectCerudendMigrationUntransferredDependencies: (manifest) =>
      collectCerudendMigrationUntransferredDependencyCensus(state, manifest, storage)
  }
}
