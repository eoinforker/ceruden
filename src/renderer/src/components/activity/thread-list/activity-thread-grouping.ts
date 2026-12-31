import { threadHasNoProject } from '../threads/thread-without-project'
import { translate } from '@/i18n/i18n'
import { getTranslationResourceVersion } from '@/i18n/translation-resource-version'
import type { Translate } from '@/i18n/use-translate'
import { formatAgentTypeLabel } from '../../../../../shared/agent-status/presentation/agent-type-label'
import { getAgentRowPrimaryText } from '../../../../../shared/agent-status/presentation/agent-row-primary-text'
import { getActivityThreadWorkspaceTitle } from '@/lib/workspace/activity/activity-thread-display'
import { isClipboardTextByteLengthOverLimit } from '../../../../../shared/clipboard/clipboard-text'
import {
  activityThreadStatusId,
  agentMeta,
  agentSummary,
  agentTitle,
  threadAgentStateLabel
} from '../threads/activity-thread-presentation'
import {
  type AgentListStatus as AgentDotState,
  AGENT_LIST_SECTIONS,
  agentListSection,
  type AgentListSection
} from '../../../../../shared/agent-status/presentation/agent-list-status'
import { FINISHED_GROUP_KEY } from './activity-thread-fold'
import type { ActivityGroupBy } from '../../../../../shared/agent-status/presentation/agents-view-thread-filters'
import type { ActivityThreadGroup, AgentPaneThread } from '../threads/activity-thread-types'

function threadSection(thread: AgentPaneThread): AgentListSection {
  return agentListSection(activityThreadStatusId(thread))
}

const sectionRank = (group: ActivityThreadGroup): number =>
  AGENT_LIST_SECTIONS.indexOf(threadSection(group.threads[0]))

function statusGroup(
  section: AgentListSection,
  t: Translate
): { key: string; label: string; state?: AgentDotState } {
  switch (section) {
    case 'needs-you':
      return {
        key: section,
        label: t('components.activity.sections.needsYou', 'Needs you'),
        state: 'waiting'
      }
    case 'failed':
      return {
        key: section,
        label: t('auto.components.activity.ActivityPrototypePage.state.failed', 'Failed'),
        state: 'failed'
      }
    case 'working':
      return {
        key: section,
        label: t('auto.components.activity.ActivityPrototypePage.state.working', 'Working'),
        state: 'working'
      }
    case 'unverifiable':
      return {
        key: section,
        label: t(
          'auto.components.activity.ActivityPrototypePage.state.unverifiable',
          'No recent update'
        ),
        state: 'unverifiable'
      }
    case 'finished':
      return {
        key: FINISHED_GROUP_KEY,
        label: t('auto.components.activity.ActivityPrototypePage.state.done', 'Done')
      }
  }
}

export function getActivityThreadGroup(
  thread: AgentPaneThread,
  groupBy: ActivityGroupBy,
  t: Translate = translate
): { key: string; label: string; state?: AgentDotState } {
  if (groupBy === 'none') {
    return { key: 'all', label: '' }
  }
  if (groupBy === 'status') {
    return statusGroup(threadSection(thread), t)
  }
  if (groupBy !== 'agent' && threadHasNoProject(thread)) {
    return { key: 'project:none', label: t('newThread.noProject', 'No project') }
  }
  if (groupBy === 'project') {
    return thread.repo
      ? { key: `project:${thread.repo.id}`, label: thread.repo.displayName }
      : {
          key: 'project:unknown',
          label: t('auto.components.activity.ActivityPrototypePage.5651b216c6', 'Unknown project')
        }
  }
  if (groupBy === 'worktree') {
    return { key: `worktree:${thread.worktree.id}`, label: thread.worktree.displayName }
  }
  return { key: `agent:${thread.agentType}`, label: formatAgentTypeLabel(thread.agentType) }
}

export function buildActivityThreadGroups(
  threads: AgentPaneThread[],
  groupBy: ActivityGroupBy,
  t?: Translate
): ActivityThreadGroup[] {
  if (groupBy === 'none') {
    return threads.length > 0 ? [{ key: 'all', label: '', threads }] : []
  }
  const groups: ActivityThreadGroup[] = []
  const groupIndexByKey = new Map<string, number>()
  for (const thread of threads) {
    const group = getActivityThreadGroup(thread, groupBy, t)
    const existingIndex = groupIndexByKey.get(group.key)
    if (existingIndex === undefined) {
      groups.push({ ...group, threads: [thread] })
      groupIndexByKey.set(group.key, groups.length - 1)
      continue
    }
    groups[existingIndex].threads.push(thread)
  }
  if (groupBy !== 'status') {
    return groups
  }
  return groups.sort((a, b) => sectionRank(a) - sectionRank(b))
}

function buildThreadSearchText(thread: AgentPaneThread): string {
  const latest = thread.latestEvent
  const stateLabel = threadAgentStateLabel(thread)
  const currentPrompt = thread.currentAgentEntry
    ? getAgentRowPrimaryText(thread.currentAgentEntry)
    : ''
  const rawCurrentPrompt = thread.currentAgentEntry?.prompt.trim() ?? ''
  const currentSummary = thread.currentAgentEntry?.lastAssistantMessage?.trim() ?? ''
  const latestEventText = latest
    ? `${agentTitle(latest)} ${agentSummary(latest)} ${agentMeta(latest)}`
    : ''
  return `${thread.paneTitle} ${getActivityThreadWorkspaceTitle(thread.worktree)} ${thread.worktree.branch ?? ''} ${thread.repo?.displayName ?? ''} ${formatAgentTypeLabel(thread.agentType)} ${stateLabel} ${currentPrompt} ${rawCurrentPrompt} ${currentSummary} ${thread.responsePreview} ${latestEventText}`.toLowerCase()
}

// Thread identity changes with its data, so cache lowercase search text across keystrokes; WeakMap releases dropped threads.
// Shared threads outlive a language switch, so the text is also keyed by the translation version.
const threadSearchTextCache = new WeakMap<AgentPaneThread, { version: number; text: string }>()
function threadSearchText(thread: AgentPaneThread): string {
  const version = getTranslationResourceVersion()
  const cached = threadSearchTextCache.get(thread)
  if (cached?.version === version) {
    return cached.text
  }
  const text = buildThreadSearchText(thread)
  threadSearchTextCache.set(thread, { version, text })
  return text
}

export const ACTIVITY_SEARCH_QUERY_MAX_BYTES = 2 * 1024

export function isActivitySearchQueryTooLarge(
  query: string,
  maxBytes = ACTIVITY_SEARCH_QUERY_MAX_BYTES
): boolean {
  return isClipboardTextByteLengthOverLimit(query, maxBytes)
}

export function createActivityThreadSearchMatcher(
  searchQuery: string
): (thread: AgentPaneThread) => boolean {
  if (isActivitySearchQueryTooLarge(searchQuery)) {
    return () => false
  }
  const trimmedQuery = searchQuery.trim()
  if (!trimmedQuery) {
    return () => true
  }
  const normalizedQuery = trimmedQuery.toLowerCase()
  return (thread) => threadSearchText(thread).includes(normalizedQuery)
}
