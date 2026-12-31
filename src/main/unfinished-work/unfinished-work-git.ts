// One workspace's uncommitted files and unpushed commits, on whichever host holds it.
import { getRepoRoutingConnectionId } from '../../shared/execution-host/execution-host'
import { isFolderRepo } from '../../shared/repository/repo-kind'
import type { UnfinishedWorkspaceFacts } from '../../shared/unfinished-work/unfinished-work'
import { countWorkspaceCleanupDirtyFiles } from '../ipc/workspace-cleanup/workspace-cleanup-git-evidence'
import { getDefaultBaseRefAsync } from '../git/refs/resolution/repo-default-base-ref'
import type { CerudenRuntimeService } from '../runtime/ceruden-runtime'

export type UnfinishedGitWorkspace = {
  id: string
  path: string
  repoId: string
  isMainWorktree: boolean
  baseRef?: string
}

export type UnfinishedGitFacts = Pick<
  UnfinishedWorkspaceFacts,
  'uncommitted' | 'uncommittedUncounted' | 'unpushed'
>

const UNREADABLE: UnfinishedGitFacts = { uncommitted: null }

/** Null for a folder; no facts for a checkout git cannot read right now. */
export async function unfinishedGitFacts(
  runtime: CerudenRuntimeService,
  workspace: UnfinishedGitWorkspace
): Promise<UnfinishedGitFacts | null> {
  const repo = runtime
    .requireStore()
    .getRepos()
    .find((row) => row.id === workspace.repoId)
  if (!repo || isFolderRepo(repo)) {
    return null
  }
  const selector = `id:${workspace.id}`
  try {
    const status = await runtime.getRuntimeGitStatus(selector)
    if (status.readError) {
      return UNREADABLE
    }
    const uncommitted = countWorkspaceCleanupDirtyFiles(status)
    const facts: UnfinishedGitFacts = {
      uncommitted,
      ...(uncommitted === null ? { uncommittedUncounted: true } : {})
    }
    const upstream = status.upstreamStatus
    if (upstream?.hasUpstream) {
      return { ...facts, unpushed: { code: 'unpushed', count: upstream.ahead } }
    }
    // A branch never pushed: its commits beyond the base are only here.
    const base = workspace.isMainWorktree
      ? undefined
      : (workspace.baseRef ??
        repo.worktreeBaseRef ??
        (getRepoRoutingConnectionId(repo) ? undefined : await getDefaultBaseRefAsync(repo.path)))
    if (!base) {
      return facts
    }
    const { summary } = await runtime.getRuntimeGitBranchCompare(selector, base, 'background')
    return summary.status === 'ready'
      ? { ...facts, unpushed: { code: 'unmerged', count: summary.commitsAhead ?? 0 } }
      : facts
  } catch {
    return UNREADABLE
  }
}
