import React from 'react'
import { Button } from '@/components/ui/button'
import { RailPageEmpty } from '@/components/rail-page/RailPageEmpty'
import { CalendarClock, SearchX } from 'lucide-react'
import {
  resolveAutomationListEmptyState,
  type AutomationListEmptyStateInput
} from './automation-list-empty-state'
import {
  recoveryActionLabel,
  type AutomationHostRecoveryAction
} from '../hosts/automation-host-status-descriptors'
import { useTranslate } from '@/i18n/use-translate'

/** Renders whichever empty/partial/failure state the list is in; nothing when rows exist. */

export type AutomationListEmptyViewProps = AutomationListEmptyStateInput & {
  onRecover?: (action: AutomationHostRecoveryAction) => void
  className?: string
}

export function AutomationListEmptyView({
  onRecover,
  className,
  ...input
}: AutomationListEmptyViewProps): React.JSX.Element | null {
  const t = useTranslate()
  const state = resolveAutomationListEmptyState(input, t)
  const recovery = state.recovery
  if (state.kind === 'rows') {
    return null
  }

  return (
    <div data-empty-state={state.kind} className={className}>
      <RailPageEmpty
        icon={state.kind === 'search-no-match' ? SearchX : CalendarClock}
        title={state.title}
        description={state.detail}
      >
        {recovery && onRecover ? (
          <Button type="button" variant="outline" size="sm" onClick={() => onRecover(recovery)}>
            {recoveryActionLabel(recovery, t)}
          </Button>
        ) : null}
      </RailPageEmpty>
    </div>
  )
}
