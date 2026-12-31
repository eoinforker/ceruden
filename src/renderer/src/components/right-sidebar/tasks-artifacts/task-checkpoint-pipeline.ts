import type { BotItem } from '../../../../../shared/bots/bot-items'
import { isBotItemLive } from '../../../../../shared/bots/bot-items'
import type { CerudenTriageThread } from '@/components/ceruden-triage/ceruden-desktop-triage-persistence'
import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'

export const TASK_CHECKPOINT_ORDER = [
  'needs_you',
  'to_verify',
  'in_progress',
  'queued',
  'done'
] as const

export type TaskCheckpointId = (typeof TASK_CHECKPOINT_ORDER)[number]

export type TaskProjectKind = 'bot' | 'repo' | 'workspace'

export type PipelineTaskItem = {
  readonly id: string
  readonly title: string
  readonly checkpoint: TaskCheckpointId
  readonly projectName: string
  readonly projectKind: TaskProjectKind
  readonly statusDetail?: string
  readonly updatedAt: number
  readonly url?: string
  readonly sourceId?: string
  readonly onOpen?: () => void
}

export type TaskCheckpointGroup = {
  readonly checkpoint: TaskCheckpointId
  readonly items: readonly PipelineTaskItem[]
}

export function taskCheckpointLabel(
  checkpoint: TaskCheckpointId,
  t: Translate = translate
): string {
  switch (checkpoint) {
    case 'needs_you':
      return t('rightSidebar.tasksArtifacts.checkpoint.needsYou', 'Needs You')
    case 'to_verify':
      return t('rightSidebar.tasksArtifacts.checkpoint.toVerify', 'To Verify')
    case 'in_progress':
      return t('rightSidebar.tasksArtifacts.checkpoint.inProgress', 'In Progress')
    case 'queued':
      return t('rightSidebar.tasksArtifacts.checkpoint.queued', 'Queued')
    case 'done':
      return t('rightSidebar.tasksArtifacts.checkpoint.done', 'Done')
  }
}

export function taskCheckpointPillClass(checkpoint: TaskCheckpointId): string {
  switch (checkpoint) {
    case 'needs_you':
      return 'ceruden-pill-needs-you'
    case 'to_verify':
      return 'ceruden-pill-to-verify'
    case 'in_progress':
      return 'ceruden-pill-in-progress'
    case 'queued':
      return 'ceruden-pill-queued'
    case 'done':
      return 'ceruden-pill-done'
  }
}

function hasOpenPrAwaitingReview(item: Pick<BotItem, 'links'>): boolean {
  return item.links.some(
    (link) =>
      (link.kind === 'pr' || link.kind === 'dispatch') &&
      link.pr?.shown === true &&
      (link.pr.state === 'open' || link.pr.state === 'draft')
  )
}

function hasCompletedWorker(item: Pick<BotItem, 'links'>): boolean {
  return item.links.some((link) => link.kind === 'dispatch' && link.state === 'completed')
}

export function classifyBotItemCheckpoint(item: BotItem): TaskCheckpointId {
  if (item.status === 'done' || item.status === 'canceled') {
    return 'done'
  }
  if (item.status === 'needs_you' || item.question !== null) {
    return 'needs_you'
  }
  if (
    item.status === 'waiting' ||
    (!isBotItemLive(item) && (hasOpenPrAwaitingReview(item) || hasCompletedWorker(item)))
  ) {
    return 'to_verify'
  }
  if (item.status === 'working' || isBotItemLive(item)) {
    return 'in_progress'
  }
  return 'queued'
}

export function botItemToPipelineTask(
  item: BotItem,
  projectName: string,
  onOpen?: () => void
): PipelineTaskItem {
  const prLink = item.links.find(
    (link) => (link.kind === 'pr' || link.kind === 'dispatch') && link.pr?.shown === true
  )
  const prUrl = prLink && 'pr' in prLink && prLink.pr?.shown ? prLink.pr.url : undefined
  const detail =
    item.question?.gist ??
    item.wait?.text ??
    (prLink && 'pr' in prLink && prLink.pr?.shown ? `PR #${prLink.pr.number}` : undefined) ??
    item.closeNote ??
    undefined

  return {
    id: `bot-item:${item.uid}`,
    title: item.title,
    checkpoint: classifyBotItemCheckpoint(item),
    projectName: item.owner.name ?? projectName,
    projectKind: 'bot',
    statusDetail: detail,
    updatedAt: item.lastActivityAt || item.updatedAt,
    url: prUrl,
    sourceId: item.uid,
    onOpen
  }
}

export function classifyTriageThreadCheckpoint(thread: CerudenTriageThread): TaskCheckpointId {
  if (thread.shelf === 'settled') {
    return 'done'
  }
  if (thread.hasPendingApproval || thread.hasError) {
    return 'needs_you'
  }
  if (thread.shelf === 'pinned') {
    return 'to_verify'
  }
  if (thread.shelf === 'working') {
    return 'in_progress'
  }
  return 'queued'
}

export function triageThreadToPipelineTask(
  thread: CerudenTriageThread,
  projectName: string,
  onOpen?: () => void
): PipelineTaskItem {
  const detail = thread.hasPendingApproval
    ? 'Awaiting approval'
    : thread.hasError
      ? 'Needs attention'
      : thread.modelLabel
  return {
    id: `thread:${thread.id}`,
    title: thread.title,
    checkpoint: classifyTriageThreadCheckpoint(thread),
    projectName,
    projectKind: 'workspace',
    statusDetail: detail,
    updatedAt: thread.updatedAt,
    sourceId: thread.id,
    onOpen
  }
}

export function groupTasksByCheckpoint(
  items: readonly PipelineTaskItem[],
  query = ''
): readonly TaskCheckpointGroup[] {
  const needle = query.trim().toLowerCase()
  const filtered = needle
    ? items.filter(
        (item) =>
          item.title.toLowerCase().includes(needle) ||
          item.projectName.toLowerCase().includes(needle) ||
          (item.statusDetail?.toLowerCase().includes(needle) ?? false)
      )
    : items

  const buckets = new Map<TaskCheckpointId, PipelineTaskItem[]>()
  for (const checkpoint of TASK_CHECKPOINT_ORDER) {
    buckets.set(checkpoint, [])
  }
  for (const item of filtered) {
    buckets.get(item.checkpoint)?.push(item)
  }

  return TASK_CHECKPOINT_ORDER.map((checkpoint) => ({
    checkpoint,
    items: (buckets.get(checkpoint) ?? []).toSorted((a, b) => b.updatedAt - a.updatedAt)
  }))
}
