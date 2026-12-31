import { formatAgentToolPreview } from '../../../../../../shared/agent-status/presentation/agent-row-tool-preview'
import { getAgentRowPrimaryText } from '../../../../../../shared/agent-status/presentation/agent-row-primary-text'
import { interactivePromptLabel } from '../../../../../../shared/native-chat/input/native-chat-interactive-prompt'
import type { TitleStatus } from '../surface/worktree-card-title-status'
import type { DashboardAgentRow } from '@/components/dashboard/rows/dashboard-agent-row'

export type CrewMood = 'needs' | 'failed' | 'working' | 'idle'

/** The card's loudest claim, whether its own title, an agent line or a folded child makes it. */
export function crewMood(status: TitleStatus | null): CrewMood {
  if (!status) {
    return 'idle'
  }
  const claims = (kind: 'needs' | 'failed'): boolean =>
    status.ownAttention === kind ||
    status.exceptions.some((exception) => exception.kind === kind) ||
    status.slotAgentSignals.allSignals.some((signal) => signal.kind === kind)
  if (claims('needs')) {
    return 'needs'
  }
  if (claims('failed')) {
    return 'failed'
  }
  return status.liveWork ? 'working' : 'idle'
}

const LIST_OR_HEADING_LEAD = /^(?:#{1,6}|[-*+>]|\d+[.)])\s+/
const INLINE_MARKS = /\*\*|__|`/g

/** The first line with words in it, without its Markdown marks. */
export function firstSpokenLine(text: string | null | undefined): string {
  for (const line of (text ?? '').split(/\r?\n/, 40)) {
    const spoken = line.trim().replace(LIST_OR_HEADING_LEAD, '').replace(INLINE_MARKS, '').trim()
    if (/[\p{L}\p{N}]/u.test(spoken)) {
      return spoken
    }
  }
  return ''
}

function rowRank(row: DashboardAgentRow, mood: CrewMood): number {
  const waiting = row.state === 'waiting' || row.state === 'blocked'
  if (mood === 'needs') {
    return waiting ? 0 : 1
  }
  return mood === 'working' && row.state === 'working' ? 0 : 1
}

/** What the agent this card speaks for last said, or what it is on. */
export function crewVoice(rows: readonly DashboardAgentRow[], mood: CrewMood): string {
  let speaker: DashboardAgentRow | null = null
  for (const row of rows) {
    if (row.rowSource === 'subagent') {
      continue
    }
    const closer = speaker === null ? -1 : rowRank(row, mood) - rowRank(speaker, mood)
    if (closer < 0 || (closer === 0 && speaker && row.entry.updatedAt > speaker.entry.updatedAt)) {
      speaker = row
    }
  }
  // A folded child is asking; the parent's last words are not the question.
  if (!speaker || (mood === 'needs' && rowRank(speaker, mood) !== 0)) {
    return ''
  }
  const { entry, state } = speaker
  const said = entry.lastAssistantMessageIsToolOutput
    ? ''
    : firstSpokenLine(entry.lastAssistantMessage)
  if (mood === 'needs') {
    const question = interactivePromptLabel(entry.interactivePrompt, entry.toolName)
    return firstSpokenLine(question) || said || formatAgentToolPreview(entry, state)
  }
  if (mood === 'working') {
    return (
      firstSpokenLine(getAgentRowPrimaryText(entry)) || said || formatAgentToolPreview(entry, state)
    )
  }
  return said || firstSpokenLine(getAgentRowPrimaryText(entry))
}
