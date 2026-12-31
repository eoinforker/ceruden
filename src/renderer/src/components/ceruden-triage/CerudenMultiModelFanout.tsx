import { useState } from 'react'
import { Check, Columns2, Layers, Sparkles } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'

export type CerudenFanoutModelOption = {
  readonly id: string
  readonly label: string
  readonly provider: string
  readonly harness?: string
}

export const DEFAULT_CERUDEN_FANOUT_MODELS: readonly CerudenFanoutModelOption[] = [
  { id: 'claude', label: 'Claude', provider: 'Anthropic', harness: 'claude-code' },
  { id: 'codex', label: 'Codex', provider: 'OpenAI', harness: 'codex' },
  { id: 'gemini', label: 'Gemini', provider: 'Google', harness: 'antigravity' },
  { id: 'omp', label: 'omp', provider: 'Open-Weight', harness: 'oh-my-pi' }
]

const MIN_FANOUT_MODELS = 2
const MAX_FANOUT_MODELS = 4

export function toggleFanoutModelSelection(
  current: readonly string[],
  modelId: string,
  options: { readonly shiftKey: boolean; readonly maxModels?: number }
): string[] {
  const cap = Math.max(
    MIN_FANOUT_MODELS,
    Math.min(options.maxModels ?? MAX_FANOUT_MODELS, MAX_FANOUT_MODELS)
  )
  if (!options.shiftKey) {
    return [modelId]
  }
  if (current.includes(modelId)) {
    return current.length > 1 ? current.filter((id) => id !== modelId) : [...current]
  }
  if (current.length >= cap) {
    return [...current.slice(1), modelId]
  }
  return [...current, modelId]
}

export type CerudenMultiModelFanoutProps = {
  readonly models?: readonly CerudenFanoutModelOption[]
  readonly selectedIds?: readonly string[]
  readonly defaultSelectedIds?: readonly string[]
  readonly prompt?: string
  readonly busy?: boolean
  readonly onSelectionChange?: (modelIds: string[]) => void
  readonly onLaunchFanout?: (
    models: readonly CerudenFanoutModelOption[],
    prompt: string
  ) => void | Promise<void>
  readonly className?: string
}

const DEFAULT_INITIAL_IDS: readonly string[] = ['claude', 'codex']

export function CerudenMultiModelFanout({
  models = DEFAULT_CERUDEN_FANOUT_MODELS,
  selectedIds: controlledIds,
  defaultSelectedIds = DEFAULT_INITIAL_IDS,
  prompt = '',
  busy = false,
  onSelectionChange,
  onLaunchFanout,
  className
}: CerudenMultiModelFanoutProps): React.JSX.Element {
  const t = useTranslate()
  const [uncontrolledIds, setUncontrolledIds] = useState<string[]>(() => [...defaultSelectedIds])
  const selectedIds = controlledIds ?? uncontrolledIds

  const updateSelection = (next: string[]): void => {
    if (controlledIds === undefined) {
      setUncontrolledIds(next)
    }
    onSelectionChange?.(next)
  }

  const handleModelClick = (modelId: string, event: React.MouseEvent<HTMLButtonElement>): void => {
    const next = toggleFanoutModelSelection(selectedIds, modelId, {
      shiftKey: event.shiftKey,
      maxModels: MAX_FANOUT_MODELS
    })
    updateSelection(next)
  }

  const selectedModels = models.filter((model) => selectedIds.includes(model.id))
  const isParallelReady = selectedModels.length >= MIN_FANOUT_MODELS

  return (
    <section
      data-ceruden-multi-model-fanout=""
      aria-label={t('ceruden.triage.fanout.label', 'Multi-model parallel fan-out')}
      className={cn(
        'space-y-2.5 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-xs',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Columns2 className="size-3.5 shrink-0 text-primary" />
          <span className="text-xs font-semibold text-foreground">
            {t('ceruden.triage.fanout.title', 'Multi-Model Fan-Out')}
          </span>
          <Badge variant={isParallelReady ? 'default' : 'compactMuted'}>
            {t('ceruden.triage.fanout.count', '{{count}}/4 selected', {
              count: selectedModels.length
            })}
          </Badge>
        </div>
        <span className="text-2xs text-muted-foreground">
          {t('ceruden.triage.fanout.hint', 'Shift-click 2–4 models for parallel worktrees')}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {models.map((model) => {
          const selected = selectedIds.includes(model.id)
          return (
            <button
              key={model.id}
              type="button"
              aria-pressed={selected}
              onClick={(event) => handleModelClick(model.id, event)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                selected
                  ? 'border-primary bg-accent text-accent-foreground'
                  : 'border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground'
              )}
            >
              {selected ? (
                <Check className="size-3 shrink-0 text-primary" />
              ) : (
                <Sparkles className="size-3 shrink-0 text-muted-foreground" />
              )}
              <span>{model.label}</span>
              <span className="text-3xs text-muted-foreground">{model.provider}</span>
            </button>
          )
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2">
        <span className="min-w-0 truncate text-2xs text-muted-foreground">
          {isParallelReady
            ? t('ceruden.triage.fanout.readySummary', 'Side-by-side worktrees: {{models}}', {
                models: selectedModels.map((m) => m.label).join(' · ')
              })
            : t(
                'ceruden.triage.fanout.selectMore',
                'Hold Shift and click another model to compare side by side.'
              )}
        </span>

        <Button
          type="button"
          size="xs"
          disabled={!isParallelReady || busy}
          onClick={() => void onLaunchFanout?.(selectedModels, prompt)}
        >
          <Layers />
          <span>
            {t('ceruden.triage.fanout.launch', 'Fan out ({{count}})', {
              count: selectedModels.length
            })}
          </span>
        </Button>
      </div>
    </section>
  )
}
