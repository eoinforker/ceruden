import { useTranslate } from '@/i18n/use-translate'

export type SidebarActivityCounts = { attention: number; working: number }

/** "Needs You: 3" / "Working: 2"; null when nothing is waiting or working, so the label stays plain. */
function useSidebarActivitySummary(counts: SidebarActivityCounts): string | null {
  const t = useTranslate()
  if (counts.attention > 0) {
    return `${t('dashboardPopout.bucket.attention', 'Needs You')}: ${counts.attention}`
  }
  if (counts.working > 0) {
    return `${t('dashboardPopout.bucket.working', 'Working')}: ${counts.working}`
  }
  return null
}

/** Beside the Threads label: how many need you, else a dot while something works. */
export function SidebarActivityBadge({
  counts
}: {
  counts: SidebarActivityCounts
}): React.JSX.Element | null {
  const summary = useSidebarActivitySummary(counts)
  if (!summary) {
    return null
  }
  return (
    <>
      <span className="sr-only">{summary}</span>
      {counts.attention > 0 ? (
        <span
          aria-hidden
          className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-agent-question px-1 text-[10px] font-semibold tabular-nums text-background"
        >
          {counts.attention > 99 ? '99+' : counts.attention}
        </span>
      ) : (
        <span aria-hidden className="size-1.5 rounded-full bg-agent-working" />
      )}
    </>
  )
}
