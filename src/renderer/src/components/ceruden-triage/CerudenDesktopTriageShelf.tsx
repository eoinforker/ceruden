import { useEffect, useMemo } from 'react'
import { CheckCheck, Undo2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  CERUDEN_TRIAGE_SHELVES,
  getShelfCounts,
  useCerudenDesktopTriageStore,
  type CerudenTriageShelf
} from './ceruden-desktop-triage-store'

export type CerudenDesktopTriageShelfProps = {
  readonly onAdvanceThread?: (nextThreadId: string | null) => void
  readonly className?: string
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false
  }
  const tag = target.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable
}

export function CerudenDesktopTriageShelf({
  onAdvanceThread,
  className
}: CerudenDesktopTriageShelfProps): React.JSX.Element {
  const t = useTranslate()
  const activeShelf = useCerudenDesktopTriageStore((state) => state.activeShelf)
  const selectedThreadId = useCerudenDesktopTriageStore((state) => state.selectedThreadId)
  const threads = useCerudenDesktopTriageStore((state) => state.threads)
  const undoStack = useCerudenDesktopTriageStore((state) => state.undoStack)
  const setActiveShelf = useCerudenDesktopTriageStore((state) => state.setActiveShelf)
  const settleAndAdvance = useCerudenDesktopTriageStore((state) => state.settleAndAdvance)
  const undoLast = useCerudenDesktopTriageStore((state) => state.undoLast)
  const pruneExpiredUndo = useCerudenDesktopTriageStore((state) => state.pruneExpiredUndo)

  const counts = useMemo(() => getShelfCounts(threads), [threads])
  const latestUndo = undoStack.at(-1) ?? null

  useEffect(() => {
    if (!latestUndo) {
      return
    }
    const remainingMs = Math.max(0, latestUndo.expiresAt - Date.now())
    const timer = window.setTimeout(() => pruneExpiredUndo(), remainingMs + 25)
    return () => window.clearTimeout(timer)
  }, [latestUndo, pruneExpiredUndo])

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (isEditableElement(event.target)) {
        return
      }
      if ((event.metaKey || event.ctrlKey) && !event.shiftKey && event.key.toLowerCase() === 'z') {
        const undone = undoLast()
        if (undone) {
          event.preventDefault()
          onAdvanceThread?.(undone.previousSelectedId)
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onAdvanceThread, undoLast])

  const shelfLabel = (shelf: CerudenTriageShelf): string => {
    if (shelf === 'pinned') {
      return t('ceruden.triage.shelf.pinned', 'Pinned')
    }
    if (shelf === 'active') {
      return t('ceruden.triage.shelf.active', 'Active')
    }
    if (shelf === 'working') {
      return t('ceruden.triage.shelf.working', 'Working')
    }
    if (shelf === 'snoozed') {
      return t('ceruden.triage.shelf.snoozed', 'Snoozed')
    }
    return t('ceruden.triage.shelf.settled', 'Settled')
  }

  const canSettle = Boolean(selectedThreadId) || counts[activeShelf] > 0

  return (
    <div
      data-ceruden-triage-shelf=""
      className={cn(
        'space-y-2 rounded-xl border border-border bg-card px-3 py-2 text-card-foreground shadow-xs',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label={t('ceruden.triage.shelvesLabel', 'Thread triage shelves')}
          className="flex flex-wrap items-center gap-1"
        >
          {CERUDEN_TRIAGE_SHELVES.map((shelf) => {
            const isSelected = activeShelf === shelf
            const count = counts[shelf]
            return (
              <button
                key={shelf}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveShelf(shelf)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                  isSelected
                    ? 'border-primary/50 bg-accent text-accent-foreground'
                    : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                <span>{shelfLabel(shelf)}</span>
                <Badge variant={isSelected ? 'default' : 'compactMuted'}>{count}</Badge>
              </button>
            )
          })}
        </div>

        <Button
          type="button"
          variant="outline"
          size="xs"
          disabled={!canSettle || activeShelf === 'settled'}
          onClick={() => {
            const nextId = settleAndAdvance()
            onAdvanceThread?.(nextId)
          }}
        >
          <CheckCheck />
          <span>{t('ceruden.triage.settleAndAdvance', 'Settle & advance')}</span>
        </Button>
      </div>

      {latestUndo ? (
        <div
          role="status"
          aria-live="polite"
          data-ceruden-triage-undo-toast=""
          className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/60 px-2.5 py-1.5 text-xs text-foreground"
        >
          <span className="min-w-0 truncate">{latestUndo.label}</span>
          <div className="flex shrink-0 items-center gap-1.5">
            <kbd className="rounded border border-border bg-background px-1 py-0.5 font-mono text-3xs text-muted-foreground">
              ⌘Z
            </kbd>
            <Button
              type="button"
              variant="outline"
              size="xs-compact"
              onClick={() => {
                const undone = undoLast()
                if (undone) {
                  onAdvanceThread?.(undone.previousSelectedId)
                }
              }}
            >
              <Undo2 />
              <span>{t('ceruden.triage.undo', 'Undo')}</span>
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  )
}
