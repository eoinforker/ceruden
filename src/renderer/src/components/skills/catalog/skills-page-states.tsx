import { BookOpen, Download, RefreshCw, SearchX } from 'lucide-react'
import { RailPageEmpty } from '@/components/rail-page/RailPageEmpty'
import { RailPageNotice } from '@/components/rail-page/RailPage'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { SKILLS_PAGE_COLUMN } from './skills-page-column'

const SKELETON_ROWS = [0, 1, 2, 3, 4, 5, 6, 7]

export function SkillsListSkeleton(): React.JSX.Element {
  const t = useTranslate()
  return (
    <div>
      <p
        className="px-(--rail-page-gutter) py-2 text-xs text-muted-foreground"
        role="status"
        aria-live="polite"
      >
        {t('auto.components.skills.SkillsPage.cd7893fbc1', 'Scanning skills')}
      </p>
      {SKELETON_ROWS.map((row) => (
        <div
          key={row}
          className="flex items-start gap-3 border-b border-border/50 px-(--rail-page-gutter) py-2.5"
        >
          <div className="mt-0.5 size-4 shrink-0 animate-pulse rounded bg-muted/70" />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="h-3.5 w-48 animate-pulse rounded bg-muted/70" />
            <div className="h-3 w-full max-w-lg animate-pulse rounded bg-muted/50" />
          </div>
        </div>
      ))}
    </div>
  )
}

export function SkillsNoMatchesState({
  onClearFilters
}: {
  onClearFilters: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <RailPageEmpty
      icon={SearchX}
      title={t('auto.components.skills.SkillsPage.6a62a0168c', 'No matches')}
      description={t(
        'auto.components.skills.SkillsPage.08a321a984',
        'No skill matches the current search and filters.'
      )}
    >
      <Button variant="outline" size="sm" onClick={onClearFilters}>
        {t('auto.components.skills.SkillsPage.clearFilters', 'Clear filters')}
      </Button>
    </RailPageEmpty>
  )
}

export function SkillsEmptyState({
  onRefresh,
  onInstallFromLink
}: {
  onRefresh: () => void
  onInstallFromLink: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <RailPageEmpty
      icon={BookOpen}
      title={t('auto.components.skills.SkillsPage.4acd6d68ec', 'No skills found')}
      description={t(
        'auto.components.skills.SkillsPage.emptyCopy',
        'The scanned skill folders are empty. Install a shared bundle, or refresh after adding a skill.'
      )}
    >
      <Button variant="outline" size="sm" onClick={onInstallFromLink}>
        <Download className="size-4" />
        {t('auto.components.skills.SkillsPage.aee7b99cc6', 'Install from link')}
      </Button>
      <Button variant="ghost" size="sm" onClick={onRefresh}>
        <RefreshCw className="size-4" />
        {t('auto.components.skills.SkillsPage.cb142070b4', 'Refresh')}
      </Button>
    </RailPageEmpty>
  )
}

export function SkillsScanErrorBand({
  detail,
  disabled,
  onRetry
}: {
  detail?: string
  disabled: boolean
  onRetry: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="border-b border-destructive/30 bg-destructive/10">
      <div
        className={cn(SKILLS_PAGE_COLUMN, 'flex flex-wrap items-center justify-between gap-3 py-2')}
      >
        {/* Announce the detail with the headline. */}
        <div className="min-w-0 flex-1" role="alert">
          <p className={cn('text-xs text-destructive', detail && 'font-medium')}>
            {t('auto.components.skills.SkillsPage.ea72d6185b', 'Could not scan skills')}
          </p>
          {detail ? (
            // Preserve multi-line git and SSH errors.
            <p className="whitespace-pre-line break-words text-xs leading-snug text-destructive">
              {detail}
            </p>
          ) : null}
        </div>
        <Button type="button" variant="outline" size="xs" disabled={disabled} onClick={onRetry}>
          {t('auto.components.skills.SkillsPage.retry', 'Retry')}
        </Button>
      </div>
    </div>
  )
}

/** One page-level sentence instead of the same reason repeated on every row. */
export function SkillsRemoteShareNotice({ hostLabel }: { hostLabel: string }): React.JSX.Element {
  const t = useTranslate()
  return (
    <RailPageNotice>
      <p className="text-xs text-muted-foreground">
        {t(
          'auto.components.skills.SkillsPage.remoteShareNotice',
          'These skills live on {{host}}. Open Skills on that machine to share them.',
          { host: hostLabel }
        )}
      </p>
    </RailPageNotice>
  )
}
