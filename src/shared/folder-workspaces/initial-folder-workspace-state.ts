import { LOCAL_EXECUTION_HOST_ID } from '../execution-host/execution-host'
import type { PersistedState } from '../ceruden-profiles/persisted-state-types'
import { projectHostSetupProjectionFromRepos } from '../project/host-setup/project-host-setup-projection'
import type { Repo } from '../repository/repo-types'
import { getRepoMainWorktreeId } from '../worktree/id'
import { WORKTREE_META_PERSISTED_DEFAULTS } from '../worktree/metadata/meta-persisted-defaults'
import { worktreeWorkspaceKey } from '../workspace/identity/workspace-scope'
import { STARTER_WORKSPACE_NAME } from './starter-workspace'

export function createInitialFolderWorkspaceState(
  state: PersistedState,
  repo: Repo
): PersistedState {
  const repos = [repo]
  const projection = projectHostSetupProjectionFromRepos(repos)
  const worktreeId = getRepoMainWorktreeId(repo)
  return {
    ...state,
    repos,
    projects: [...projection.projects],
    projectHostSetups: [...projection.setups],
    // Named apart from its project, which would otherwise read as the same thing twice.
    worktreeMeta: {
      ...state.worktreeMeta,
      [worktreeId]: {
        ...WORKTREE_META_PERSISTED_DEFAULTS,
        displayName: STARTER_WORKSPACE_NAME,
        comment: '',
        isUnread: false,
        sortOrder: Date.now(),
        lastActivityAt: Date.now()
      }
    },
    workspaceSession: {
      ...state.workspaceSession,
      activeRepoId: repo.id,
      activeWorktreeId: worktreeId,
      activeWorkspaceKey: worktreeWorkspaceKey(worktreeId),
      activeWorkspaceExecutionHostId: LOCAL_EXECUTION_HOST_ID,
      activeTabId: null
    }
  }
}
