import React from 'react'
import { cn } from '@/lib/class-names'
import {
  formatAutomationLastRunCell,
  type AutomationLastRunSnapshot
} from './automation-list-last-run'
import { AutomationListRunStrip } from './AutomationListRunStrip'
import type { AutomationRunStatus } from '../../../../../shared/automations/history/automation-run'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'

export function AutomationListLastRunCell({
  snapshot,
  recentStatuses,
  now
}: {
  snapshot: AutomationLastRunSnapshot
  /** Newest first; absent where the host or service keeps no history. */
  recentStatuses?: readonly AutomationRunStatus[]
  now: number
}): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const cell = formatAutomationLastRunCell(snapshot, now, t, intlLocale)
  const failed = cell.tone === 'failed'
  const hasStrip = (recentStatuses?.length ?? 0) > 1
  const words = (
    <span
      className={cn(
        'inline-flex min-w-0 items-center gap-1.5 truncate',
        failed ? 'text-destructive' : 'text-muted-foreground'
      )}
      title={cell.title}
    >
      {cell.tone !== 'never' && !hasStrip ? (
        <span
          className={cn(
            'size-1.5 shrink-0 rounded-full',
            failed ? 'bg-destructive' : 'bg-muted-foreground/70'
          )}
          aria-hidden="true"
        />
      ) : null}
      <span className="truncate">{cell.text}</span>
    </span>
  )
  return hasStrip && recentStatuses ? (
    <span className="flex min-w-0 flex-col items-start justify-center gap-1.5">
      <AutomationListRunStrip statuses={recentStatuses} />
      {words}
    </span>
  ) : (
    words
  )
}
