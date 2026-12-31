import { useEffect, useRef, useState } from 'react'
import { History, RotateCcw, ShieldCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  countActiveTtsrRules,
  countTotalTtsrTriggers,
  type CerudenTtsrCorrection,
  type CerudenTtsrRule
} from './ceruden-hud-types'

const EMPTY_CORRECTIONS: readonly CerudenTtsrCorrection[] = []

export type CerudenTtsrBadgeProps = {
  readonly rules: readonly CerudenTtsrRule[]
  readonly corrections?: readonly CerudenTtsrCorrection[]
  readonly onToggleRule?: (ruleId: string, enabled: boolean) => void
  readonly className?: string
}

function formatCorrectionTime(at: number): string {
  const date = new Date(at)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
}

export function CerudenTtsrBadge({
  rules,
  corrections = EMPTY_CORRECTIONS,
  onToggleRule,
  className
}: CerudenTtsrBadgeProps): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const activeCount = countActiveTtsrRules(rules)
  const triggerCount = countTotalTtsrTriggers(rules, corrections)

  useEffect(() => {
    if (!open) {
      return
    }
    const handlePointerDown = (event: PointerEvent): void => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        setOpen(false)
      }
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div ref={containerRef} data-ceruden-ttsr="" className={cn('relative inline-flex', className)}>
      <button
        type="button"
        aria-expanded={open}
        aria-label={t('ceruden.hud.ttsr.openPopover', 'Inspect Time-Traveling Stream Rules')}
        onClick={() => setOpen((curr) => !curr)}
        className={cn(
          'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-2xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
          triggerCount > 0
            ? 'border-status-warning-border bg-status-warning-background text-status-warning-text'
            : 'border-border bg-card text-foreground hover:bg-accent hover:text-accent-foreground'
        )}
      >
        <History className="size-3 shrink-0" />
        <span>{t('ceruden.hud.ttsr.label', 'TTSR')}</span>
        <span className="font-mono">{activeCount}</span>
        {triggerCount > 0 ? (
          <Badge variant="warning">
            {t('ceruden.hud.ttsr.triggersCount', '{{count}} corrected', { count: triggerCount })}
          </Badge>
        ) : null}
      </button>

      {open ? (
        <div
          role="dialog"
          aria-label={t('ceruden.hud.ttsr.dialogTitle', 'Time-Traveling Stream Rules')}
          className="absolute top-full right-0 z-40 mt-1.5 w-80 space-y-3 rounded-xl border border-border bg-popover p-3 text-popover-foreground shadow-lg"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="size-3.5 text-primary" />
              <span className="text-xs font-semibold text-foreground">
                {t('ceruden.hud.ttsr.popoverHeading', 'Stream Rules (TTSR)')}
              </span>
            </div>
            <Badge variant="compactMuted">
              {t('ceruden.hud.ttsr.activeRules', '{{count}} active', { count: activeCount })}
            </Badge>
          </div>

          <div className="space-y-1.5">
            <p className="text-3xs font-medium tracking-wide text-muted-foreground uppercase">
              {t('ceruden.hud.ttsr.rulesHeading', 'Active rules')}
            </p>
            {rules.length === 0 ? (
              <p className="text-2xs text-muted-foreground">
                {t('ceruden.hud.ttsr.noRules', 'No stream rules configured.')}
              </p>
            ) : (
              <ul className="space-y-1">
                {rules.map((rule) => (
                  <li
                    key={rule.id}
                    className="flex items-center justify-between gap-2 rounded-md border border-border bg-background/60 px-2 py-1.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-2xs font-medium text-foreground">{rule.name}</p>
                      <code className="block truncate font-mono text-3xs text-muted-foreground">
                        {rule.pattern}
                      </code>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {rule.triggerCount > 0 ? (
                        <Badge variant="warning">{rule.triggerCount}</Badge>
                      ) : null}
                      {onToggleRule ? (
                        <Button
                          type="button"
                          variant={rule.enabled ? 'outline' : 'ghost-muted'}
                          size="xs-compact"
                          onClick={() => onToggleRule(rule.id, !rule.enabled)}
                        >
                          {rule.enabled
                            ? t('ceruden.common.on', 'On')
                            : t('ceruden.common.off', 'Off')}
                        </Button>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="space-y-1.5 border-t border-border pt-2">
            <p className="text-3xs font-medium tracking-wide text-muted-foreground uppercase">
              {t('ceruden.hud.ttsr.correctionsHeading', 'Mid-stream course corrections')}
            </p>
            {corrections.length === 0 ? (
              <p className="text-2xs text-muted-foreground">
                {t('ceruden.hud.ttsr.noCorrections', 'No stream rewinds triggered in this turn.')}
              </p>
            ) : (
              <ul className="scrollbar-sleek max-h-36 space-y-1.5 overflow-y-auto">
                {corrections.map((item) => (
                  <li
                    key={item.id}
                    className="space-y-0.5 rounded-md border border-status-warning-border bg-status-warning-background px-2 py-1.5 text-2xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 font-medium text-status-warning-text">
                        <RotateCcw className="size-2.5" />
                        {item.ruleName}
                      </span>
                      <span className="font-mono text-3xs text-muted-foreground">
                        {item.rewoundTokens
                          ? t('ceruden.hud.ttsr.rewoundTokens', '-{{count}} tok', {
                              count: item.rewoundTokens
                            })
                          : formatCorrectionTime(item.at)}
                      </span>
                    </div>
                    <p className="text-foreground">{item.summary}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : null}
    </div>
  )
}
