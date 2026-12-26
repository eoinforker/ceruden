import type { Repo } from '../../../../shared/repository/repo-types'
import type { DetectedWorktree, GitWorktreeInfo } from '../../../../shared/worktree/types'
import type { Store } from '../../../persistence/loading-store/store'
import { buildDetectedGitWorktreesAsync } from './hosted-detected-git-worktrees'
import { buildDetectedGitWorktrees } from './ssh-worktree-fallback'

// Starting the helper process takes far longer than building this many rows here.
const MAX_ROWS_BUILT_HERE = 50

/** Null when the listing was overtaken while the helper worked. */
export async function buildDetectedWorktreeRows(
  store: Store,
  repo: Repo,
  gitWorktrees: GitWorktreeInfo[],
  isCurrent: () => boolean
): Promise<DetectedWorktree[] | null> {
  const buildHere = (): DetectedWorktree[] => buildDetectedGitWorktrees(store, repo, gitWorktrees)
  const rows = gitWorktrees.length + (repo.importedExternalWorktreePaths?.length ?? 0)
  return rows <= MAX_ROWS_BUILT_HERE
    ? buildHere()
    : buildDetectedGitWorktreesAsync(store, repo, gitWorktrees, { isCurrent, fallback: buildHere })
}
