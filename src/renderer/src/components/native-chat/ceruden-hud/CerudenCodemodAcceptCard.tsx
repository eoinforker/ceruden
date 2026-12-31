import { useState } from 'react'
import { Check, ChevronDown, ChevronRight, FileCode2, Sparkles, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { CerudenStagedCodemod } from './ceruden-hud-types'

export type CerudenCodemodAcceptCardProps = {
  readonly codemod: CerudenStagedCodemod
  readonly busy?: boolean
  readonly defaultExpanded?: boolean
  readonly onAccept?: (codemodId: string) => void | Promise<void>
  readonly onReject?: (codemodId: string) => void | Promise<void>
  readonly className?: string
}

export function CerudenCodemodAcceptCard({
  codemod,
  busy = false,
  defaultExpanded = true,
  onAccept,
  onReject,
  className
}: CerudenCodemodAcceptCardProps): React.JSX.Element {
  const t = useTranslate()
  const [expanded, setExpanded] = useState(defaultExpanded)
  const status = codemod.status ?? 'pending'

  return (
    <section
      data-ceruden-codemod-card={codemod.id}
      className={cn(
        'overflow-hidden rounded-xl border border-border bg-card text-card-foreground shadow-xs',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-3 py-2">
        <button
          type="button"
          onClick={() => setExpanded((curr) => !curr)}
          aria-expanded={expanded}
          className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {expanded ? (
            <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" />
          ) : (
            <ChevronRight className="size-3.5 shrink-0 text-muted-foreground" />
          )}
          <Sparkles className="size-3.5 shrink-0 text-primary" />
          <Badge variant="compactOutline">ast_edit</Badge>
          <span className="truncate text-xs font-semibold text-foreground">{codemod.summary}</span>
        </button>

        <div className="flex shrink-0 items-center gap-1.5">
          <Badge variant="compactMuted">
            {t('ceruden.hud.codemod.replacements', '{{count}} replacements', {
              count: codemod.totalReplacements
            })}
          </Badge>
          <Badge variant="compactSubtle">
            {t('ceruden.hud.codemod.files', '{{count}} files', {
              count: codemod.files.length
            })}
          </Badge>
        </div>
      </div>

      {codemod.rulePattern ? (
        <div className="border-b border-border bg-background/60 px-3 py-1.5 font-mono text-2xs text-muted-foreground">
          {codemod.rulePattern}
        </div>
      ) : null}

      {expanded ? (
        <div className="divide-y divide-border">
          {codemod.files.map((file) => (
            <div key={file.filePath} className="space-y-1.5 px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex min-w-0 items-center gap-1.5 font-mono text-2xs text-foreground">
                  <FileCode2 className="size-3 shrink-0 text-muted-foreground" />
                  <span className="truncate">{file.filePath}</span>
                </span>
                <span className="shrink-0 text-3xs text-muted-foreground">
                  {t('ceruden.hud.codemod.fileHits', '{{count}} hits', {
                    count: file.replacements
                  })}
                </span>
              </div>
              <div className="grid gap-1 font-mono text-2xs">
                <pre className="overflow-x-auto rounded border border-destructive/25 bg-destructive/10 px-2 py-1 text-destructive">
                  <code>{`- ${file.beforeSnippet}`}</code>
                </pre>
                <pre className="overflow-x-auto rounded border border-status-success-border bg-status-success-background px-2 py-1 text-status-success">
                  <code>{`+ ${file.afterSnippet}`}</code>
                </pre>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-2 border-t border-border bg-muted/20 px-3 py-2">
        <span className="text-2xs text-muted-foreground">
          {status === 'pending'
            ? t('ceruden.hud.codemod.atomicHint', 'Atomic staged rewrite: review before applying')
            : status === 'accepted'
              ? t('ceruden.hud.codemod.appliedNotice', 'Codemod applied atomically')
              : t('ceruden.hud.codemod.rejectedNotice', 'Staged codemod discarded')}
        </span>

        {status === 'pending' ? (
          <div className="flex shrink-0 items-center gap-1.5">
            <Button
              type="button"
              variant="ghost-muted"
              size="xs"
              disabled={busy}
              onClick={() => void onReject?.(codemod.id)}
            >
              <X />
              <span>{t('ceruden.hud.codemod.reject', 'Reject')}</span>
            </Button>
            <Button
              type="button"
              size="xs"
              disabled={busy}
              onClick={() => void onAccept?.(codemod.id)}
            >
              <Check />
              <span>{t('ceruden.hud.codemod.accept', 'Accept')}</span>
            </Button>
          </div>
        ) : (
          <Badge variant={status === 'accepted' ? 'success' : 'compactMuted'}>
            {status === 'accepted'
              ? t('ceruden.hud.codemod.accepted', 'Accepted')
              : t('ceruden.hud.codemod.rejected', 'Rejected')}
          </Badge>
        )}
      </div>
    </section>
  )
}
