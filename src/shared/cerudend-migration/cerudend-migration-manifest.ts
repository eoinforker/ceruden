import type { FolderWorkspace } from '../folder-workspaces/folder-workspace-types'
import type { Automation } from '../automations/automation-definition'
import type { AutomationRun } from '../automations/history/automation-run'
import type { CerudendMigrationManifestVersion } from './cerudend-migration-manifest-validation'
import type { ProjectGroup } from '../project/groups/project-group-types'
import type { Repo } from '../repository/repo-types'
import type { SparsePreset } from '../worktree/create-types'
import type { WorkspaceLineage, WorktreeLineage } from '../worktree/lineage-types'
import type { WorktreeMeta } from '../worktree/meta-types'
import type { RetiredNameRegistry } from '../worktree/naming/retired-name-registry'
import type { WorkspaceSessionState } from '../workspace-session/workspace-session-state-types'
import type { CerudendMigrationClientStatePayload } from './cerudend-migration-client-state'
import type {
  CerudendMigrationSnapshotUploadState,
  CerudendMigrationTerminalScrollbackSnapshot
} from './cerudend-migration-scrollback'
import type { CerudendMigrationBlobUploadState } from './cerudend-migration-blob-transfer'

import { isRecord } from './cerudend-migration-manifest-fields'

/** The relay-era SSH source: on the wire it never carries `kind` (see cerudend-migration-source-kind). */
export type CerudendMigrationSshManifestSource = {
  sshTargetId: string
  sshTargetGeneration: number | null
  targetLabel: string
}

/** Explicit desktop WSL project scope prevents destination path inference; generation orders delta moves. */
export type CerudendMigrationLocalWslManifestSource = {
  kind: 'local-wsl'
  distro: string
  /** The distro's registry id, when known: a re-registered distro of the same name is another one. */
  distroGuid?: string
  scopeRepoIds: string[]
  scopeFolderWorkspaceIds: string[]
  generation: number
}

export type CerudendMigrationManifestSource =
  | CerudendMigrationSshManifestSource
  | CerudendMigrationLocalWslManifestSource

export type CerudendMigrationCatalogPayload = {
  repositories: Repo[]
  projectGroups: ProjectGroup[]
  folderWorkspaces: FolderWorkspace[]
  dormantState?: CerudendMigrationDormantStatePayload
}

export type CerudendMigrationDormantWorktreeMeta = {
  sourceKey: string
  worktreeId: string
  meta: WorktreeMeta
}

export type CerudendMigrationDormantWorktreeLineage = {
  sourceKey: string
  worktreeId: string
  lineage: WorktreeLineage
}

export type CerudendMigrationDormantWorkspaceLineage = {
  sourceKey: string
  childWorkspaceKey: string
  lineage: WorkspaceLineage
}

export type CerudendMigrationDormantRetiredNames = {
  repoId: string
  registry: RetiredNameRegistry
}

export type CerudendMigrationDormantRetirementNamespace = {
  sourceNamespaceKeys: string[]
  namespaceKey: string
  registry: RetiredNameRegistry
}

export type CerudendMigrationAutomationRunHistoryRef = {
  sha256: string
  byteLength: number
}

export type CerudendMigrationDormantStatePayload = {
  version: 1
  worktreeMeta: CerudendMigrationDormantWorktreeMeta[]
  worktreeLineage: CerudendMigrationDormantWorktreeLineage[]
  workspaceLineage: CerudendMigrationDormantWorkspaceLineage[]
  sparsePresets: SparsePreset[]
  retiredWorktreeNames: CerudendMigrationDormantRetiredNames[]
  retiredWorktreeNamespaces: CerudendMigrationDormantRetirementNamespace[]
  workspaceSession?: WorkspaceSessionState
  terminalScrollbackSnapshots?: CerudendMigrationTerminalScrollbackSnapshot[]
  automations?: Automation[]
  /** Inline runs, as older desktops send them; never alongside `automationRunHistory`. */
  automationRuns?: AutomationRun[]
  /** Digest of the runs sent as an `automation-run-history` blob, so history never bounds the manifest. */
  automationRunHistory?: CerudendMigrationAutomationRunHistoryRef
  /** Client-owned durable intent projected to the destination authority. */
  clientState?: CerudendMigrationClientStatePayload
}

export type CerudendMigrationManifest = {
  version: CerudendMigrationManifestVersion
  migrationId: string
  createdAt: string
  source: CerudendMigrationManifestSource
  payload: CerudendMigrationCatalogPayload
  /** Destination runtime identity used to re-key desktop routing after commit. */
  destinationEnvironmentId?: string
  manifestSha256: string
}

export type CerudendMigrationImportReceipt = {
  version: CerudendMigrationManifestVersion
  migrationId: string
  manifestSha256: string
  source: CerudendMigrationManifestSource
  importedAt: string
  repositoryIds: string[]
  projectGroupIds: string[]
  folderWorkspaceIds: string[]
}

export type CerudendMigrationStagedCatalog = {
  version: CerudendMigrationManifestVersion
  manifest: CerudendMigrationManifest
  stagedAt: string
}

export type CerudendMigrationCatalogState =
  | {
      state: 'absent'
      migrationId: string
      manifestSha256: string
    }
  | {
      state: 'staged'
      migrationId: string
      manifestSha256: string
      stagedAt: string
      snapshotUploads?: CerudendMigrationSnapshotUploadState[]
      /** Blobs staged so far; absent from hosts without the blob channel. */
      blobUploads?: CerudendMigrationBlobUploadState[]
    }
  | {
      state: 'committed'
      migrationId: string
      manifestSha256: string
      receipt: CerudendMigrationImportReceipt
    }

export type CerudendMigrationCatalogAbortResult = CerudendMigrationCatalogState & {
  aborted: boolean
  durableAbsent?: true
}

export type CerudendMigrationCatalogReference = Pick<
  CerudendMigrationManifest,
  'migrationId' | 'manifestSha256'
>

/** An abort by reference: no receipt, since an evicted one is rebuilt only from the manifest. */
export type CerudendMigrationCatalogReferenceAbortResult = CerudendMigrationCatalogReference & {
  state: 'absent' | 'committed'
  aborted: boolean
  durableAbsent?: true
  /** The receipt was flushed before this answer; older hosts never send it. */
  durableCommitted?: true
}

export function cerudendMigrationManifestHashInput(
  manifest: Omit<CerudendMigrationManifest, 'manifestSha256'>
): string {
  return serializeCerudendMigrationValue(manifest)
}

export function serializeCerudendMigrationValue(value: unknown): string {
  return JSON.stringify(canonicalizeJsonValue(value))
}

function canonicalizeJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJsonValue)
  }
  if (!isRecord(value)) {
    return value
  }
  return Object.fromEntries(
    Object.entries(value)
      .filter(([, entry]) => entry !== undefined)
      .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
      .map(([key, entry]) => [key, canonicalizeJsonValue(entry)])
  )
}
