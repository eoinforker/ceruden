import { useMemo, useState } from 'react'
import { Loader2, Search, Sparkles, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { VisualArtifactCard } from './VisualArtifactCard'
import {
  VISUAL_ARTIFACT_KINDS,
  filterVisualArtifacts,
  visualArtifactKindLabel,
  type VisualArtifactItem,
  type VisualArtifactKind
} from './visual-artifact-model'

export type VisualArtifactsGalleryProps = {
  readonly items: readonly VisualArtifactItem[]
  readonly nowMs?: number
  readonly selectedSlug?: string | null
  readonly loading?: boolean
  readonly hasMore?: boolean
  readonly loadingMore?: boolean
  readonly onLoadMore?: () => void
  readonly onOpen: (item: VisualArtifactItem) => void
  readonly onCite?: (item: VisualArtifactItem) => void
  readonly onCopyLink?: (shareUrl: string) => Promise<boolean> | void
  readonly className?: string
}

export function VisualArtifactsGallery({
  items,
  nowMs,
  selectedSlug = null,
  loading = false,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  onOpen,
  onCite,
  onCopyLink,
  className
}: VisualArtifactsGalleryProps): React.JSX.Element {
  const t = useTranslate()
  const [mountNowMs] = useState(() => Date.now())
  const effectiveNowMs = nowMs ?? mountNowMs
  const [query, setQuery] = useState('')
  const [kindFilter, setKindFilter] = useState<VisualArtifactKind | 'all'>('all')

  const presentKinds = useMemo(() => {
    const present = new Set(items.map((item) => item.kind))
    return VISUAL_ARTIFACT_KINDS.filter((kind) => present.has(kind))
  }, [items])

  const filtered = useMemo(
    () => filterVisualArtifacts(items, query, kindFilter),
    [items, query, kindFilter]
  )

  return (
    <div
      data-visual-artifacts-gallery=""
      className={cn('flex min-h-0 flex-1 flex-col gap-2.5', className)}
    >
      <div className="space-y-2 px-3 pt-2.5">
        <div className="relative flex items-center">
          <Search
            aria-hidden
            className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('artifacts.gallery.searchPlaceholder', 'Search artifacts…')}
            aria-label={t('artifacts.gallery.searchLabel', 'Search artifacts')}
            className="h-7 w-full rounded-lg border border-border bg-background pr-7 pl-7.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label={t('artifacts.gallery.clearSearch', 'Clear search')}
              className="absolute right-1.5 inline-flex size-4 cursor-pointer items-center justify-center rounded text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <X aria-hidden className="size-3" />
            </button>
          ) : null}
        </div>

        {presentKinds.length > 1 ? (
          <div
            role="group"
            aria-label={t('artifacts.gallery.filterByKind', 'Filter by artifact type')}
            className="flex flex-wrap items-center gap-1"
          >
            <button
              type="button"
              aria-pressed={kindFilter === 'all'}
              onClick={() => setKindFilter('all')}
              className={cn(
                'cursor-pointer rounded-full border px-2 py-0.5 text-3xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                kindFilter === 'all'
                  ? 'border-primary/40 bg-primary/10 text-foreground'
                  : 'border-border/70 bg-background text-muted-foreground hover:bg-accent hover:text-foreground'
              )}
            >
              {t('artifacts.gallery.filterAll', 'All')}
            </button>
            {presentKinds.map((kind) => (
              <button
                key={kind}
                type="button"
                aria-pressed={kindFilter === kind}
                onClick={() => setKindFilter(kind)}
                className={cn(
                  'cursor-pointer rounded-full border px-2 py-0.5 text-3xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  kindFilter === kind
                    ? 'border-primary/40 bg-primary/10 text-foreground'
                    : 'border-border/70 bg-background text-muted-foreground hover:bg-accent hover:text-foreground'
                )}
              >
                {visualArtifactKindLabel(kind, t)}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="scrollbar-sleek min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {loading && items.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground">
            <Loader2 aria-hidden className="size-4 animate-spin" />
            <span>{t('artifacts.gallery.loading', 'Loading artifacts…')}</span>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border/80 bg-background/60 px-4 py-8 text-center">
            <Sparkles aria-hidden className="size-5 text-muted-foreground/70" />
            <p className="text-xs font-medium text-foreground">
              {items.length === 0
                ? t('artifacts.gallery.emptyTitle', 'No artifacts yet')
                : t('artifacts.gallery.noMatches', 'No matching artifacts')}
            </p>
            <p className="max-w-56 text-2xs text-muted-foreground">
              {items.length === 0
                ? t(
                    'artifacts.gallery.emptyDescription',
                    'Generated previews, charts, diffs, and shared pages will appear here.'
                  )
                : t(
                    'artifacts.gallery.noMatchesHint',
                    'Try a different search term or clear the type filter.'
                  )}
            </p>
            {items.length > 0 && (query || kindFilter !== 'all') ? (
              <Button
                type="button"
                variant="outline"
                size="xs"
                onClick={() => {
                  setQuery('')
                  setKindFilter('all')
                }}
              >
                {t('artifacts.gallery.resetFilters', 'Reset filters')}
              </Button>
            ) : null}
          </div>
        ) : (
          <>
            <div data-visual-artifacts-grid="" className="grid grid-cols-2 gap-2.5">
              {filtered.map((item) => (
                <VisualArtifactCard
                  key={item.id}
                  item={item}
                  nowMs={effectiveNowMs}
                  selected={selectedSlug === item.slug}
                  onOpen={onOpen}
                  onCite={onCite}
                  onCopyLink={onCopyLink}
                />
              ))}
            </div>
            {hasMore && onLoadMore ? (
              <div className="mt-3 flex justify-center">
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  disabled={loadingMore}
                  onClick={onLoadMore}
                >
                  {loadingMore ? <Loader2 className="animate-spin" /> : null}
                  <span>{t('artifacts.gallery.loadMore', 'Load more')}</span>
                </Button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </div>
  )
}
