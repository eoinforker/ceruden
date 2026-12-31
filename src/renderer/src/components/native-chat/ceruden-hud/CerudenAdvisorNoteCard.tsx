import { AlertOctagon, AlertTriangle, Check, Info, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { CerudenAdvisorNote, CerudenAdvisorSeverity } from './ceruden-hud-types'

export type CerudenAdvisorNoteCardProps = {
  readonly note: CerudenAdvisorNote
  readonly onAccept?: (noteId: string) => void
  readonly onDismiss?: (noteId: string) => void
  readonly onOpenLocation?: (filePath: string, line?: number) => void
  readonly className?: string
}

function severityMeta(severity: CerudenAdvisorSeverity): {
  readonly borderClass: string
  readonly badgeVariant: 'compactMuted' | 'warning' | 'destructive'
} {
  if (severity === 'blocker') {
    return { borderClass: 'border-l-destructive', badgeVariant: 'destructive' }
  }
  if (severity === 'concern') {
    return { borderClass: 'border-l-status-warning', badgeVariant: 'warning' }
  }
  return { borderClass: 'border-l-primary', badgeVariant: 'compactMuted' }
}

function SeverityIcon({
  severity
}: {
  readonly severity: CerudenAdvisorSeverity
}): React.JSX.Element {
  if (severity === 'blocker') {
    return <AlertOctagon className="size-3.5 shrink-0 text-destructive" />
  }
  if (severity === 'concern') {
    return <AlertTriangle className="size-3.5 shrink-0 text-status-warning-text" />
  }
  return <Info className="size-3.5 shrink-0 text-primary" />
}

export function CerudenAdvisorNoteCard({
  note,
  onAccept,
  onDismiss,
  onOpenLocation,
  className
}: CerudenAdvisorNoteCardProps): React.JSX.Element {
  const t = useTranslate()
  const status = note.status ?? 'pending'
  const meta = severityMeta(note.severity)
  const severityLabel =
    note.severity === 'blocker'
      ? t('ceruden.hud.advisor.blocker', 'Blocker')
      : note.severity === 'concern'
        ? t('ceruden.hud.advisor.concern', 'Concern')
        : t('ceruden.hud.advisor.aside', 'Aside')

  return (
    <aside
      data-ceruden-advisor-note={note.id}
      data-severity={note.severity}
      className={cn(
        'space-y-2 rounded-lg border border-border border-l-4 bg-card px-3 py-2.5 text-card-foreground shadow-xs',
        meta.borderClass,
        status === 'dismissed' && 'opacity-60',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <SeverityIcon severity={note.severity} />
          <Badge variant={meta.badgeVariant}>{severityLabel}</Badge>
          <span className="truncate text-2xs font-medium text-muted-foreground">
            {t('ceruden.hud.advisor.byModel', 'Advisor · {{model}}', {
              model: note.advisorModel
            })}
          </span>
        </div>

        {status === 'pending' ? (
          <div className="flex shrink-0 items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="xs-compact"
              onClick={() => onAccept?.(note.id)}
            >
              <Check />
              <span>{t('ceruden.hud.advisor.accept', 'Accept')}</span>
            </Button>
            <Button
              type="button"
              variant="ghost-muted"
              size="xs-compact"
              onClick={() => onDismiss?.(note.id)}
            >
              <X />
              <span>{t('ceruden.hud.advisor.dismiss', 'Dismiss')}</span>
            </Button>
          </div>
        ) : (
          <Badge variant={status === 'accepted' ? 'success' : 'compactMuted'}>
            {status === 'accepted'
              ? t('ceruden.hud.advisor.accepted', 'Accepted')
              : t('ceruden.hud.advisor.dismissed', 'Dismissed')}
          </Badge>
        )}
      </div>

      {note.title ? <p className="text-xs font-semibold text-foreground">{note.title}</p> : null}

      <p className="select-text text-xs leading-relaxed text-foreground">{note.message}</p>

      {note.filePath ? (
        <button
          type="button"
          onClick={() => onOpenLocation?.(note.filePath!, note.line)}
          className="inline-flex cursor-pointer items-center rounded bg-muted px-1.5 py-0.5 font-mono text-3xs text-muted-foreground hover:bg-accent hover:text-accent-foreground"
        >
          {note.line ? `${note.filePath}:${note.line}` : note.filePath}
        </button>
      ) : null}
    </aside>
  )
}
