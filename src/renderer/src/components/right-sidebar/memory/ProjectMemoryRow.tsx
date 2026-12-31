import { Check, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { formatUiShortTimeAgo } from '@/i18n/short-time-ago'
import { useIntlLocale, useTranslate, type Translate } from '@/i18n/use-translate'
import type { ProjectMemoryRecord } from '../../../../../shared/project-memory/project-memory'

function writerOf({ by, elsewhere }: ProjectMemoryRecord, t: Translate): string {
  if (by.kind === 'person') {
    return elsewhere
      ? t('projectMemory.youElsewhere', 'You, on another computer')
      : t('projectMemory.you', 'You')
  }
  return by.name || by.workspace || t('projectMemory.anAgent', 'An agent')
}

function RowButton({
  label,
  onClick,
  children
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon-xs" aria-label={label} onClick={onClick}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

export function ProjectMemoryRow({
  record,
  now,
  onEdit,
  onRemove,
  onEnd
}: {
  record: ProjectMemoryRecord
  now: number
  onEdit?: (record: ProjectMemoryRecord) => void
  onRemove?: (record: ProjectMemoryRecord) => void
  onEnd?: (record: ProjectMemoryRecord) => void
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const claim = record.kind === 'claim'
  const minutesLeft = Math.max(1, Math.ceil(((record.endsAt ?? now) - now) / 60_000))
  return (
    <li className="group/memory rounded-md px-2 py-1.5 hover:bg-accent focus-within:bg-accent">
      {record.topic ? (
        <p className="text-[13px] font-medium break-words first-letter:uppercase">
          {record.topic.replaceAll('-', ' ')}
        </p>
      ) : null}
      {claim ? (
        <ul className="font-mono text-xs">
          {record.files.map((file) => (
            <li key={file} className="truncate" title={file}>
              {file}
            </li>
          ))}
        </ul>
      ) : null}
      {record.text ? (
        <p className="text-[13px] leading-snug break-words whitespace-pre-wrap">{record.text}</p>
      ) : null}
      <div className="flex min-h-6 items-center gap-1 text-[11px] text-muted-foreground">
        <span className="min-w-0 flex-1 truncate">
          {writerOf(record, t)}
          {' · '}
          {claim
            ? t('projectMemory.minutesLeft', '{{count}} min left', { count: minutesLeft })
            : formatUiShortTimeAgo(record.at, locale, now)}
        </span>
        <span className="flex shrink-0 opacity-0 group-focus-within/memory:opacity-100 group-hover/memory:opacity-100">
          {onEdit ? (
            <RowButton label={t('projectMemory.change', 'Change')} onClick={() => onEdit(record)}>
              <Pencil />
            </RowButton>
          ) : null}
          {onEnd ? (
            <RowButton
              label={t('projectMemory.letGo', 'Let others edit these')}
              onClick={() => onEnd(record)}
            >
              <Check />
            </RowButton>
          ) : null}
          {onRemove ? (
            <RowButton label={t('projectMemory.remove', 'Remove')} onClick={() => onRemove(record)}>
              <Trash2 />
            </RowButton>
          ) : null}
        </span>
      </div>
    </li>
  )
}
