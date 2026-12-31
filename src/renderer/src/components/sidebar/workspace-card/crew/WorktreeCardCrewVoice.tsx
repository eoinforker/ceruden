import React, { useMemo } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useWorktreeAgentExpansionState } from '../activity/worktree-card-agents-expansion-state'
import { useWorktreeAgentDisplay } from '../activity/use-worktree-agent-display'
import type { WorktreeCardController } from '../controller/use-worktree-card-controller'
import { useWorktreeCardTitleStatus } from '../surface/worktree-card-title-status'
import { crewMood, crewVoice } from './crew-voice'

/** What this card's agent last said, beside its marks. An open agent list says it line by line, so the count stands in. */
export function WorktreeCardCrewVoice({
  card
}: {
  card: WorktreeCardController
}): React.JSX.Element | null {
  const t = useTranslate()
  const mood = crewMood(useWorktreeCardTitleStatus())
  const { compactRootListExpanded } = useWorktreeAgentExpansionState(
    card.worktree.id,
    card.worktree.hostId
  )
  const rows = card.inlineAgentRows
  const said = useMemo(
    () => (compactRootListExpanded ? '' : crewVoice(rows, mood)),
    [compactRootListExpanded, mood, rows]
  )
  const voice =
    said ||
    (mood === 'needs'
      ? t('sidebar.crew.waiting', 'Waiting for you')
      : mood === 'idle' && rows.length > 0
        ? t('sidebar.crew.quiet', 'No messages yet')
        : '')
  const { showAgentModels } = useWorktreeAgentDisplay()
  const agents = rows.filter((row) => row.rowSource !== 'subagent')
  if (compactRootListExpanded) {
    return agents.length > 1 ? (
      <span className="min-w-0 flex-1 truncate text-xs leading-4 text-muted-foreground">
        {t('sidebar.agentSummary.agentCount', '{{count}} agents', {
          count: agents.length,
          defaultValue_one: '{{count}} agent'
        })}
      </span>
    ) : null
  }
  if (!voice) {
    return null
  }
  const model = showAgentModels && agents.length === 1 ? agents[0].entry.model?.trim() : ''
  return (
    <>
      <span
        className={cn(
          'min-w-0 flex-1 truncate text-xs leading-4',
          mood === 'needs' ? 'text-agent-question-text' : 'text-muted-foreground'
        )}
      >
        {voice}
      </span>
      {model ? (
        <span
          className="max-w-24 shrink-0 truncate font-mono text-3xs text-muted-foreground"
          title={model}
        >
          {model}
        </span>
      ) : null}
    </>
  )
}
