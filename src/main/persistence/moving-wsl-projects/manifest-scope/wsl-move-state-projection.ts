import type { ExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { PersistedState } from '../../../../shared/ceruden-profiles/persisted-state-types'
import type { PersistedUIState } from '../../../../shared/ceruden-profiles/persisted-ui-state-types'
import type { WorkspaceSessionState } from '../../../../shared/workspace-session/workspace-session-state-types'
import type { WslMappedDrive } from '../../../../shared/wsl-move/wsl-mapped-drive-paths'

export type WslMoveProjectionScope = {
  distro: string
  /** The move's mapped drives, from its cutover. */
  mappedDrives?: readonly WslMappedDrive[]
  repoIds: ReadonlySet<string>
  folderWorkspaceIds: ReadonlySet<string>
  ownerHostId: ExecutionHostId
  /** Equivalent host IDs on this side: local, runtime:wsl:<d>, wsl:<d>. */
  hostAliases: readonly string[]
}

export type WslMoveProjectionInput = {
  state: Pick<
    PersistedState,
    | 'repos'
    | 'projects'
    | 'projectGroups'
    | 'folderWorkspaces'
    | 'sparsePresetsByRepo'
    | 'retiredWorktreeNamesByRepo'
    | 'mobileClientTabSelectionsByDeviceId'
    | 'worktreeMeta'
    | 'worktreeMetaByIdentity'
    | 'worktreeIdentityAliases'
    | 'worktreeLineageById'
    | 'workspaceLineageByChildKey'
    | 'crossStoreLineageByChildKey'
    | 'automations'
    | 'automationRuns'
  >
  session: Partial<WorkspaceSessionState>
  ui?: Partial<PersistedUIState>
}
