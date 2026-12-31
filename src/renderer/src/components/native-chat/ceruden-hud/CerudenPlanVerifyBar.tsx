import { AlertCircle, CheckCircle2, Circle, Code2, Loader2 } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  computePlanProgressPct,
  type CerudenPlanStep,
  type CerudenPlanStepStatus,
  type CerudenSymbolChip
} from './ceruden-hud-types'

const DEFAULT_STEPS: readonly CerudenPlanStep[] = [
  { id: 'plan', label: 'Plan', status: 'completed' },
  { id: 'edit', label: 'Edit', status: 'active' },
  { id: 'verify', label: 'Visual Check', status: 'pending' },
  { id: 'done', label: 'Done', status: 'pending' }
]

const EMPTY_SYMBOLS: readonly CerudenSymbolChip[] = []

export type CerudenPlanVerifyBarProps = {
  readonly steps?: readonly CerudenPlanStep[]
  readonly activeStepId?: CerudenPlanStep['id']
  readonly symbolChips?: readonly CerudenSymbolChip[]
  readonly onSelectStep?: (step: CerudenPlanStep) => void
  readonly onJumpToSymbol?: (chip: CerudenSymbolChip) => void
  readonly className?: string
}

function StepIcon({ status }: { readonly status: CerudenPlanStepStatus }): React.JSX.Element {
  if (status === 'completed') {
    return <CheckCircle2 className="size-3.5 shrink-0 text-status-success" />
  }
  if (status === 'active') {
    return <Loader2 className="size-3.5 shrink-0 animate-spin text-primary" />
  }
  if (status === 'failed') {
    return <AlertCircle className="size-3.5 shrink-0 text-destructive" />
  }
  return <Circle className="size-3.5 shrink-0 text-muted-foreground" />
}

export function CerudenPlanVerifyBar({
  steps = DEFAULT_STEPS,
  activeStepId,
  symbolChips = EMPTY_SYMBOLS,
  onSelectStep,
  onJumpToSymbol,
  className
}: CerudenPlanVerifyBarProps): React.JSX.Element {
  const t = useTranslate()
  const progressPct = computePlanProgressPct(steps)

  return (
    <div
      data-ceruden-plan-verify-bar=""
      aria-label={t('ceruden.hud.planBar.label', 'Plan and verification progress')}
      className={cn(
        'space-y-2 rounded-xl border border-border bg-card px-3 py-2 text-card-foreground shadow-xs',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ol className="flex flex-wrap items-center gap-1">
          {steps.map((step, index) => {
            const isFocused = activeStepId === step.id || step.status === 'active'
            return (
              <li key={step.id} className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => onSelectStep?.(step)}
                  aria-current={isFocused ? 'step' : undefined}
                  title={step.detail}
                  className={cn(
                    'inline-flex cursor-pointer items-center gap-1.5 rounded-md border px-2 py-1 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                    isFocused
                      ? 'border-primary/40 bg-accent text-accent-foreground'
                      : 'border-transparent text-muted-foreground hover:bg-muted hover:text-foreground'
                  )}
                >
                  <StepIcon status={step.status} />
                  <span>{step.label}</span>
                </button>
                {index < steps.length - 1 ? (
                  <span aria-hidden className="text-2xs text-muted-foreground/60">
                    →
                  </span>
                ) : null}
              </li>
            )
          })}
        </ol>

        <span className="font-mono text-2xs text-muted-foreground">
          {t('ceruden.hud.planBar.percent', '{{pct}}%', { pct: progressPct })}
        </span>
      </div>

      <div className="h-1 w-full overflow-hidden rounded-full bg-muted">
        <div
          style={{ width: `${progressPct}%` }}
          className="h-full rounded-full bg-primary transition-[width] duration-200"
        />
      </div>

      {symbolChips.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {symbolChips.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => onJumpToSymbol?.(chip)}
              title={chip.line ? `${chip.filePath}:${chip.line}` : chip.filePath}
              className="inline-flex max-w-52 cursor-pointer items-center gap-1 rounded-md border border-border bg-background px-2 py-0.5 font-mono text-3xs text-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Code2 className="size-2.5 shrink-0 text-primary" />
              <span className="truncate">{chip.symbol}</span>
              {chip.line ? (
                <span className="shrink-0 text-muted-foreground">:{chip.line}</span>
              ) : null}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}
