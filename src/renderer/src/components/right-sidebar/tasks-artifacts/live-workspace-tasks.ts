import type {
  DashboardCard,
  DashboardSnapshot,
  DashboardWorkspace
} from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import type { GitStatusEntry } from '../../../../../shared/git/status/git-status-types'
import { revealDashboardAgent } from '@/components/dashboard/navigation/reveal-dashboard-agent'
import { activateAndRevealWorkspace } from '@/lib/workspace/activation/worktree-activation'
import type { PipelineTaskItem, TaskCheckpointId } from './task-checkpoint-pipeline'

/** Encode per-worktree dirty counts as a primitive string so store selectors stay referentially stable without returning the hot map. */
export function serializeDirtyCountsByWorktree(
  gitStatusByWorktree: Record<string, readonly GitStatusEntry[] | undefined>
): string {
  const parts: string[] = []
  for (const worktreeId of Object.keys(gitStatusByWorktree).sort()) {
    const count = gitStatusByWorktree[worktreeId]?.length ?? 0
    if (count > 0) {
      parts.push(`${worktreeId}\u001f${count}`)
    }
  }
  return parts.join('\u001e')
}

export function parseDirtyCountsSignature(signature: string): ReadonlyMap<string, number> {
  const map = new Map<string, number>()
  if (!signature) {
    return map
  }
  for (const entry of signature.split('\u001e')) {
    const sep = entry.lastIndexOf('\u001f')
    if (sep <= 0) {
      continue
    }
    const count = Number.parseInt(entry.slice(sep + 1), 10)
    if (count > 0) {
      map.set(entry.slice(0, sep), count)
    }
  }
  return map
}

function hasActiveReview(card: Pick<DashboardCard, 'hasReview' | 'review'>): boolean {
  return Boolean(card.hasReview || card.review?.state === 'open' || card.review?.state === 'draft')
}

function hasMeaningfulCardActivity(card: DashboardCard): boolean {
  return Boolean(
    card.finishedAt ||
    card.task.trim() ||
    card.conversationName?.trim() ||
    card.lastUserMessage?.trim() ||
    card.lastAgentMessage?.trim()
  )
}

export function classifyDashboardCardCheckpoint(
  card: DashboardCard,
  dirtyFileCount: number
): TaskCheckpointId | null {
  if (card.bucket === 'attention' || card.dotState === 'blocked' || card.dotState === 'waiting') {
    return 'needs_you'
  }
  if (card.bucket === 'working' || card.dotState === 'working') {
    return 'in_progress'
  }
  if (card.bucket === 'done') {
    return dirtyFileCount > 0 || hasActiveReview(card) ? 'to_verify' : 'done'
  }
  if (dirtyFileCount > 0 || hasActiveReview(card)) {
    return 'to_verify'
  }
  return hasMeaningfulCardActivity(card) ? 'done' : null
}

function formatCardProjectName(card: Pick<DashboardCard, 'repoName' | 'worktreeName'>): string {
  const repo = card.repoName.trim()
  const worktree = card.worktreeName.trim()
  if (repo && worktree && repo !== worktree) {
    return `${repo} · ${worktree}`
  }
  return repo || worktree || 'Workspace'
}

function formatDirtyCount(count: number): string {
  return count === 1 ? '1 uncommitted file' : `${count} uncommitted files`
}

function formatCardStatusDetail(
  card: DashboardCard,
  checkpoint: TaskCheckpointId,
  dirtyFileCount: number
): string | undefined {
  if (checkpoint === 'needs_you') {
    return card.askSummary || card.lastAgentMessage || 'Waiting for your input'
  }
  if (checkpoint === 'to_verify') {
    const parts: string[] = []
    if (card.review?.number) {
      parts.push(`PR #${card.review.number}`)
    }
    if (dirtyFileCount > 0) {
      parts.push(formatDirtyCount(dirtyFileCount))
    }
    if (parts.length > 0) {
      return `${parts.join(' · ')} · Ready to inspect`
    }
    return card.lastAgentMessage || 'Ready to review'
  }
  if (checkpoint === 'in_progress') {
    if (card.workingMode === 'monitoring') {
      return 'Monitoring progress'
    }
    return card.lastAgentMessage || card.task || 'Working…'
  }
  return card.lastAgentMessage || undefined
}

export function dashboardCardToPipelineTask(
  card: DashboardCard,
  dirtyFileCount: number,
  onOpen?: () => void
): PipelineTaskItem | null {
  const checkpoint = classifyDashboardCardCheckpoint(card, dirtyFileCount)
  if (!checkpoint) {
    return null
  }
  const title =
    card.conversationName?.trim() ||
    card.task.trim() ||
    card.lastUserMessage?.trim() ||
    card.worktreeName.trim() ||
    card.repoName.trim()

  const updatedAt =
    card.statusUpdatedAt || card.finishedAt || card.stateChangedAt || card.startedAt || 0

  return {
    id: `agent:${card.paneKey}`,
    title,
    checkpoint,
    projectName: formatCardProjectName(card),
    projectKind: card.workspaceKind === 'folder' ? 'workspace' : 'repo',
    statusDetail: formatCardStatusDetail(card, checkpoint, dirtyFileCount),
    updatedAt,
    sourceId: card.paneKey,
    onOpen:
      onOpen ??
      (() => {
        revealDashboardAgent({
          repoId: card.repoId,
          worktreeId: card.worktreeId,
          executionHostId: card.executionHostId,
          tabId: card.tabId,
          leafId: card.leafId
        })
      })
  }
}

export function dashboardWorkspaceDiffToPipelineTask(
  workspace: DashboardWorkspace,
  dirtyFileCount: number,
  generatedAt: number,
  onOpen?: () => void
): PipelineTaskItem {
  const fileLabel = formatDirtyCount(dirtyFileCount)
  const detailParts: string[] = []
  if (workspace.review?.number) {
    detailParts.push(`PR #${workspace.review.number}`)
  }
  detailParts.push(fileLabel)
  return {
    id: `workspace-diff:${workspace.worktreeId}`,
    title: workspace.worktreeName.trim() || workspace.repoName.trim() || 'Workspace changes',
    checkpoint: 'to_verify',
    projectName: workspace.repoName.trim() || workspace.worktreeName.trim() || 'Workspace',
    projectKind: workspace.workspaceKind === 'folder' ? 'workspace' : 'repo',
    statusDetail: `${detailParts.join(' · ')} · Ready to inspect`,
    updatedAt: generatedAt,
    sourceId: workspace.worktreeId,
    onOpen:
      onOpen ??
      (() => {
        activateAndRevealWorkspace(
          workspace.worktreeId,
          workspace.executionHostId ? { executionHostId: workspace.executionHostId } : undefined
        )
      })
  }
}

export function projectDashboardSnapshotToPipelineTasks(
  snapshot: DashboardSnapshot,
  dirtyCountsByWorktree: ReadonlyMap<string, number>
): readonly PipelineTaskItem[] {
  const tasks: PipelineTaskItem[] = []
  const worktreesWithAgentTasks = new Set<string>()

  for (const card of snapshot.cards) {
    const dirtyCount = dirtyCountsByWorktree.get(card.worktreeId) ?? 0
    const mapped = dashboardCardToPipelineTask(card, dirtyCount)
    if (mapped) {
      tasks.push(mapped)
      worktreesWithAgentTasks.add(card.worktreeId)
    }
  }

  for (const workspace of snapshot.workspaces ?? []) {
    if (worktreesWithAgentTasks.has(workspace.worktreeId)) {
      continue
    }
    const dirtyCount = dirtyCountsByWorktree.get(workspace.worktreeId) ?? 0
    if (dirtyCount > 0) {
      tasks.push(dashboardWorkspaceDiffToPipelineTask(workspace, dirtyCount, snapshot.generatedAt))
    }
  }

  return tasks
}
