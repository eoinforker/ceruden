import React from 'react'
import { ChevronDown } from 'lucide-react'
import { AgentStateDot } from '@/components/agent/status/AgentStateDot'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useNow } from '@/lib/window-activity/use-now'
import { cn } from '@/lib/class-names'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import {
  formatAbsoluteDate,
  activityThreadStatusId,
  formatRelativeTime,
  threadAgentStateLabel
} from '../threads/activity-thread-presentation'
import type { ActivityThreadGroup, AgentPaneThread } from '../threads/activity-thread-types'
import { FINISHED_GROUP_KEY, unreadInActivityGroup } from './activity-thread-fold'
import { FilledBellIcon } from '../../sidebar/workspace-card/identity/worktree-card-glyphs'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'

import './activity-thread-options-menu'

export function EventTime({
  timestamp,
  compact = false,
  className
}: {
  timestamp: number
  compact?: boolean
  className?: string
}): React.JSX.Element {
  const intlLocale = useIntlLocale()
  // Memoized rows ignore unrelated writes; refresh this leaf from the visibility-gated 30s clock, matching WorktreeCardAgents.
  const now = useNow(30_000)
  const absolute = formatAbsoluteDate(timestamp, intlLocale)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className={cn(
            'rounded text-muted-foreground hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
            compact ? 'px-0 py-0 text-2xs tabular-nums' : 'px-1 py-0.5 text-xs',
            className
          )}
          aria-label={absolute}
          onClick={(event) => event.stopPropagation()}
        >
          {compact
            ? formatUiShortTimeAgo(timestamp, intlLocale, now)
            : formatRelativeTime(timestamp, now, intlLocale)}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right" sideOffset={6}>
        {absolute}
      </TooltipContent>
    </Tooltip>
  )
}

export function ThreadAgentStateIndicator({
  thread
}: {
  thread: AgentPaneThread
}): React.JSX.Element {
  const t = useTranslate()
  const state = activityThreadStatusId(thread)
  const label = threadAgentStateLabel(thread, t)
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex size-4 shrink-0 items-center justify-center">
          <AgentStateDot state={state} size="md" title={null} unread={thread.unread} />
        </span>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}

export function ActivityStatusGroupHeader({
  group,
  collapsed = false,
  onToggle,
  className
}: {
  group: ActivityThreadGroup
  collapsed?: boolean
  onToggle?: () => void
  className?: string
}): React.JSX.Element {
  const t = useTranslate()
  const isInteractive = Boolean(onToggle)
  const needsYou = group.key === 'needs-you'
  const quiet = group.key === FINISHED_GROUP_KEY
  const hiddenUnread = collapsed ? unreadInActivityGroup(group) : 0
  return (
    <div
      role={isInteractive ? 'button' : undefined}
      tabIndex={isInteractive ? 0 : undefined}
      aria-expanded={isInteractive ? !collapsed : undefined}
      onClick={onToggle}
      onKeyDown={
        isInteractive
          ? (event) => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault()
                onToggle?.()
              }
            }
          : undefined
      }
      className={cn(
        'group flex h-7 select-none items-center gap-1.5 rounded-md px-1.5 py-1 text-xs outline-none transition-colors focus-visible:ring-1 focus-visible:ring-ring',
        isInteractive && 'cursor-pointer hover:bg-accent/60',
        className
      )}
    >
      {isInteractive ? (
        <ChevronDown
          aria-hidden
          className={cn(
            'size-3 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none',
            collapsed && '-rotate-90'
          )}
        />
      ) : null}
      {group.state ? (
        <span className="inline-flex size-4 shrink-0 items-center justify-center">
          <AgentStateDot state={group.state} size="sm" />
        </span>
      ) : null}
      <span
        className={cn(
          'min-w-0 truncate',
          needsYou
            ? 'font-semibold text-agent-question-text'
            : quiet
              ? 'font-medium text-muted-foreground'
              : 'font-medium text-foreground/80'
        )}
      >
        {group.label}
      </span>
      <span
        className={cn(
          'shrink-0 tabular-nums',
          needsYou ? 'font-semibold text-agent-question-text' : 'text-muted-foreground'
        )}
      >
        {group.threads.length}
      </span>
      {hiddenUnread > 0 ? (
        <span className="ml-auto inline-flex shrink-0 items-center gap-1 font-medium text-foreground/80 tabular-nums">
          <FilledBellIcon className="size-3 text-unread-bell" />
          {t('components.activity.sections.unread', '{{count}} unread', { count: hiddenUnread })}
        </span>
      ) : null}
    </div>
  )
}
