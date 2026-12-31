import React from 'react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import type { ThreadReadFilter } from '../../../../../shared/agent-status/presentation/agents-view-thread-filters'

export function ActivityThreadListEmpty({
  query,
  readFilter,
  onClearFilters
}: {
  query: string
  readFilter: ThreadReadFilter
  onClearFilters: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const filtered = query.trim() !== '' || readFilter !== 'all'
  return (
    <div className="flex flex-col items-center gap-1.5 px-3 py-8 text-center text-xs text-muted-foreground">
      {filtered ? (
        <>
          <span>
            {t(
              'auto.components.activity.ActivityPrototypePage.7cd632006b',
              'No agent activity matches these filters.'
            )}
          </span>
          <Button type="button" variant="link" size="inlineText" onClick={onClearFilters}>
            {t('activityInbox.clearFilters', 'Clear filters')}
          </Button>
        </>
      ) : (
        <span>{t('components.activity.empty.list', 'No agents yet')}</span>
      )}
    </div>
  )
}
