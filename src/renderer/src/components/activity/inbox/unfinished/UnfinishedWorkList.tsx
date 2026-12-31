import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type { UnfinishedItem } from '../../../../../../shared/unfinished-work/unfinished-work'
import { unfinishedReasonLabel } from './unfinished-reason-label'

/** An item and the computer it is on; null is this one. */
export type HostedUnfinishedItem = UnfinishedItem & { environmentId: string | null }

export function UnfinishedWorkList({
  items,
  now,
  onOpen,
  onDismiss
}: {
  items: readonly HostedUnfinishedItem[]
  now: number
  onOpen: (item: HostedUnfinishedItem) => void
  onDismiss: (item: HostedUnfinishedItem) => void
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  if (items.length === 0) {
    return (
      <p className="px-2 py-1.5 text-[11px] text-muted-foreground">
        {t('unfinishedWork.none', 'Nothing left unfinished')}
      </p>
    )
  }
  const dismiss = t('unfinishedWork.dismiss', 'Dismiss')
  return (
    <ul className="flex flex-col">
      {items.map((item) => {
        const title = item.chat
          ? item.chat.name || t('unfinishedWork.untitled', 'Untitled chat')
          : item.workspaceName
        const where = item.chat ? item.workspaceName : t('unfinishedWork.workspace', 'Workspace')
        return (
          <li
            key={`${item.environmentId}:${item.key}`}
            className="group/unfinished flex items-center gap-1 rounded-md pr-1 hover:bg-accent focus-within:bg-accent"
          >
            <button
              type="button"
              className="flex min-w-0 flex-1 flex-col gap-0.5 rounded-md px-2 py-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              onClick={() => onOpen(item)}
            >
              <span className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-[13px] font-medium text-foreground">
                  {title}
                </span>
                <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                  {formatUiShortTimeAgo(item.at, locale, now)}
                </span>
              </span>
              <span className="text-xs text-foreground">
                {item.reasons.map((reason) => unfinishedReasonLabel(reason, t)).join(' · ')}
              </span>
              <span className="truncate text-[11px] text-muted-foreground">{where}</span>
            </button>
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  aria-label={dismiss}
                  onClick={() => onDismiss(item)}
                >
                  <X />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="left">{dismiss}</TooltipContent>
            </Tooltip>
          </li>
        )
      })}
    </ul>
  )
}
