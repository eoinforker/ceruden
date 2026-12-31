import React from 'react'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import type { AutomationRunStatus } from '../../../../../shared/automations/history/automation-run'
import { getToneForAutomationRunStatus } from '../../../../../shared/automation-last-run'

/** The latest runs as small blocks, oldest first, so a pattern of failures shows at a glance. */
export function AutomationListRunStrip({
  statuses
}: {
  /** Newest first. */
  statuses: readonly AutomationRunStatus[]
}): React.JSX.Element | null {
  const t = useTranslate()
  if (statuses.length < 2) {
    return null
  }
  const tones = statuses.map(getToneForAutomationRunStatus).toReversed()
  const count = (tone: (typeof tones)[number]): number =>
    tones.filter((entry) => entry === tone).length
  const label = t(
    'components.automations.runStrip.label',
    'Last {{total}} runs: {{done}} done, {{failed}} failed, {{skipped}} skipped',
    {
      total: tones.length,
      done: count('succeeded'),
      failed: count('failed'),
      skipped: count('skipped')
    }
  )
  return (
    <span role="img" aria-label={label} title={label} className="flex gap-[3px]">
      {tones.map((tone, index) => (
        <span
          // Position is the identity: the strip is one run's place among the latest.
          key={index}
          className={cn(
            'h-3 w-1.5 rounded-[2px]',
            tone === 'succeeded' && 'bg-status-success',
            tone === 'failed' && 'bg-destructive',
            tone === 'running' && 'animate-pulse bg-foreground motion-reduce:animate-none',
            tone !== 'succeeded' &&
              tone !== 'failed' &&
              tone !== 'running' &&
              'border border-muted-foreground/60'
          )}
        />
      ))}
    </span>
  )
}
