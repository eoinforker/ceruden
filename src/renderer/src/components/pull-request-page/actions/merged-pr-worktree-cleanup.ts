import { useAppStore } from '@/store/index'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import { getIndexedAllWorktrees } from '@/store/slices/worktrees/listing/worktree-catalog-index'
import { runWorktreeDelete } from '@/components/sidebar/workspace-actions/deletion/delete-worktree-flow'
import { translate } from '@/i18n/i18n'
import { normalizeRuntimePathForComparison } from '../../../../../shared/file-access/cross-platform-path'
import type { Worktree } from '../../../../../shared/worktree/types'
import type { GitHubWorkItem } from '../../../../../shared/github/work-items/work-item-types'

function findMergedPullRequestCleanupWorktree(
  item: GitHubWorkItem,
  repoPath: string | null,
  repoId: string | null
): Worktree | null {
  const worktrees = getIndexedAllWorktrees(selectWorktreesByRepo(useAppStore.getState())).filter(
    (wt) => !wt.isMainWorktree && (!item.repoHostId || !wt.hostId || wt.hostId === item.repoHostId)
  )
  const targetRepoId = repoId ?? item.repoId ?? null
  const normalizedPath = repoPath ? normalizeRuntimePathForComparison(repoPath) : null
  if (normalizedPath) {
    const byPath = worktrees.find(
      (wt) =>
        (!targetRepoId || wt.repoId === targetRepoId) &&
        normalizeRuntimePathForComparison(wt.path) === normalizedPath
    )
    if (byPath) {
      return byPath
    }
  }
  if (!targetRepoId) {
    return null
  }
  return (
    worktrees.find(
      (wt) =>
        wt.repoId === targetRepoId &&
        (wt.linkedPR === item.number ||
          wt.linkedItems?.some(
            (l) => l.provider === 'github' && l.type === 'pr' && l.number === item.number
          ))
    ) ??
    (item.branchName
      ? (worktrees.find((wt) => wt.repoId === targetRepoId && wt.branch === item.branchName) ??
        null)
      : null)
  )
}

export function buildMergedPullRequestCleanupToastAction(
  item: GitHubWorkItem,
  repoPath: string | null,
  repoId: string | null
): { action: { label: string; onClick: () => void } } | undefined {
  const cleanupWorktree = findMergedPullRequestCleanupWorktree(item, repoPath, repoId)
  if (!cleanupWorktree) {
    return undefined
  }
  return {
    action: {
      label: translate('auto.components.PullRequestPage.cleanUpWorktree', 'Clean up worktree'),
      onClick: () => {
        void runWorktreeDelete(cleanupWorktree.id, {
          expectedInstanceId: cleanupWorktree.instanceId,
          ...(cleanupWorktree.hostId ? { expectedHostId: cleanupWorktree.hostId } : {})
        })
      }
    }
  }
}
