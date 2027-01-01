import { isStarterProject, starterWorkspaceId } from '@/lib/agent-session/launch/thread-place'
import { selectKnownWorktreeById } from '@/store/workspaces/selection/known-worktree-selection'
import type { AppState } from '@/store/types'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'

export function selectOnboardingWorkspaceId(state: AppState): string | null {
  if (selectKnownWorktreeById(state, state.activeWorktreeId)) {
    return state.activeWorktreeId
  }
  const starterRepo = state.repos.find(isStarterProject)
  if (!starterRepo) {
    return null
  }
  const starterWorktree = state
    .allWorktrees()
    .find((worktree) => worktree.repoId === starterRepo.id && !worktree.isArchived)
  return starterWorktree?.id ?? null
}

/** Always resolves or creates the starter folder workspace when the user chose "Start from nothing". */
export async function resolveOnboardingStarterWorkspaceId(
  readState: () => AppState
): Promise<string | null> {
  const resolved = await starterWorkspaceId(LOCAL_EXECUTION_HOST_ID).catch(() => null)
  return resolved ?? selectOnboardingWorkspaceId(readState())
}
