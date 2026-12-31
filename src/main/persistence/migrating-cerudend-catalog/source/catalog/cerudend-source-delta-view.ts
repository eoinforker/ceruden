// Export only additions from older builds by subtracting prior migrations from a profile copy.
import type {
  CerudendMigrationCatalogPayload,
  CerudendMigrationDormantStatePayload,
  CerudendMigrationManifest,
  CerudendMigrationManifestSource
} from '../../../../../shared/cerudend-migration/cerudend-migration-manifest'
import type { FolderWorkspace } from '../../../../../shared/folder-workspaces/folder-workspace-types'
import type { ProjectGroup } from '../../../../../shared/project/groups/project-group-types'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { StoreRuntimeState } from '../../../loading-store/store-runtime-state'
import { subtractCerudendSourceCatalogState } from './cerudend-source-catalog-subtraction'
import {
  collectCerudendMigrationUntransferredDependencyCensus,
  type CerudendMigrationSourceDependencyCensus
} from '../sessions/cerudend-source-dependency-census'
import { subtractCerudendMigrationSourceDormantState } from '../dormancy/cerudend-source-dormant-subtraction'
import { collectCerudendMigrationSourceDormantState } from '../dormancy/cerudend-source-dormant-state'
import { subtractCerudendMigrationScopeWorkspaceSession } from '../sessions/cerudend-source-workspace-session-subtraction'

export type CerudendMigrationDeltaView = {
  getRepos: () => Repo[]
  getFolderWorkspaces: () => FolderWorkspace[]
  getProjectGroups: () => ProjectGroup[]
  collectCerudendMigrationSourceDormantState: (
    source: CerudendMigrationManifestSource,
    catalog: CerudendMigrationCatalogPayload,
    destinationEnvironmentId?: string
  ) => CerudendMigrationDormantStatePayload
  inspectCerudendMigrationUntransferredDependencies: (
    manifest: CerudendMigrationManifest
  ) => CerudendMigrationSourceDependencyCensus
}

/** moved includes today's edits to previously migrated rows. */
export function createCerudendMigrationDeltaView(
  runtime: Pick<StoreRuntimeState, 'state' | 'terminalScrollbackSnapshotStorage'>,
  moved: CerudendMigrationManifest
): CerudendMigrationDeltaView {
  const state = structuredClone(runtime.state)
  subtractCerudendSourceCatalogState(state, moved)
  subtractCerudendMigrationSourceDormantState(state, moved)
  // The server owns the moved projects' tabs now, even ones the older build left unmovable.
  subtractCerudendMigrationScopeWorkspaceSession(state, moved)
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
