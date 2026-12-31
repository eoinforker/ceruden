import { ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { UnfinishedWorkList, type HostedUnfinishedItem } from './UnfinishedWorkList'
import type { UnfinishedWorkReading } from './unfinished-work-client'

/** `reading`: undefined while looking, null when it could not be read. */
export function UnfinishedWorkPanel({
  open,
  reading,
  onToggle,
  onRetry,
  onOpen,
  onDismiss
}: {
  open: boolean
  reading: UnfinishedWorkReading | null | undefined
  onToggle: () => void
  onRetry?: () => void
  onOpen: (item: HostedUnfinishedItem) => void
  onDismiss: (item: HostedUnfinishedItem) => void
}): React.JSX.Element {
  const t = useTranslate()
  const note = 'px-2 py-1.5 text-[11px] text-muted-foreground'
  return (
    <div className="flex max-h-[50%] shrink-0 flex-col border-t border-border px-1.5 py-1">
      <Button
        type="button"
        variant="ghost"
        size="xs"
        className="shrink-0 justify-start"
        aria-expanded={open}
        onClick={onToggle}
      >
        <ChevronRight className={cn('size-3.5', open && 'rotate-90')} aria-hidden />
        {t('unfinishedWork.title', 'Unfinished work')}
        {open && reading && reading.items.length > 0 ? (
          <span className="text-muted-foreground tabular-nums">{reading.items.length}</span>
        ) : null}
      </Button>
      {open ? (
        <div className="min-h-0 overflow-y-auto scrollbar-sleek">
          {reading === undefined ? (
            <p className={note}>{t('unfinishedWork.looking', 'Looking…')}</p>
          ) : reading === null ? (
            <div className="flex items-center justify-between gap-2 px-2 py-1.5">
              <p className="text-[11px] text-muted-foreground">
                {t('unfinishedWork.unreadable', 'Could not check just now.')}
              </p>
              {onRetry ? (
                <Button type="button" variant="link" size="inlineText" onClick={onRetry}>
                  {t('unfinishedWork.tryAgain', 'Try again')}
                </Button>
              ) : null}
            </div>
          ) : (
            <>
              <UnfinishedWorkList
                items={reading.items}
                now={reading.at}
                onOpen={onOpen}
                onDismiss={onDismiss}
              />
              {reading.moreWorkspaces ? (
                <p className={note}>
                  {t('unfinishedWork.more', 'Older workspaces were not checked.')}
                </p>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </div>
  )
}
