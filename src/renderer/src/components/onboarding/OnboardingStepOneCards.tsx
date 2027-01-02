import { ArrowRight, Check, Copy, Sparkles } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { setupAgentLabel } from './onboarding-agent-setup-catalog'
import type { FreeStarterController } from './use-free-starter-setup'

export function OnboardingDetectedAgentsCard({
  detectedAgents,
  selectedAgent,
  busy,
  onPickAgent,
  onOpenAccountsSettings,
  onContinue
}: {
  detectedAgents: readonly TuiAgent[]
  selectedAgent: TuiAgent | null
  busy: boolean
  onPickAgent: (agent: TuiAgent) => void
  onOpenAccountsSettings: () => void
  onContinue: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-xs">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">
          {t('components.onboarding.guided.readyOnMac', 'Ready on this computer')}
        </span>
        <Badge variant="secondary">
          {t('components.onboarding.guided.detectedCount', '{{count}} detected', {
            count: detectedAgents.length
          })}
        </Badge>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {detectedAgents.map((id) => {
          const isSelected = (selectedAgent ?? detectedAgents[0]) === id
          return (
            <button
              key={id}
              type="button"
              onClick={() => onPickAgent(id)}
              aria-pressed={isSelected}
              className={cn(
                'inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium transition-colors cursor-pointer',
                isSelected
                  ? 'border-ring bg-accent text-foreground ring-1 ring-ring/40'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground'
              )}
            >
              <AgentIcon agent={id} size={15} />
              <span>{setupAgentLabel(id, t)}</span>
              {isSelected ? <Check className="size-3.5" /> : null}
            </button>
          )
        })}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3">
        <Button
          type="button"
          variant="ghost-muted"
          size="xs"
          disabled={busy}
          onClick={onOpenAccountsSettings}
        >
          {t('components.onboarding.guided.manageAccounts', 'Connect accounts in Settings')}
        </Button>
        <Button type="button" size="sm" disabled={busy} onClick={onContinue}>
          {t('components.onboarding.guided.continue', 'Continue')}
          <ArrowRight className="size-3.5" />
        </Button>
      </div>
    </div>
  )
}

export function OnboardingZeroAgentStarterCards({
  freeStarter,
  settingUpFree,
  busy,
  copied,
  onCopyPrompt
}: {
  freeStarter: FreeStarterController
  settingUpFree: boolean
  busy: boolean
  copied: boolean
  onCopyPrompt: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <>
      <div className="rounded-xl border border-border bg-card p-4 shadow-xs transition-colors hover:border-muted-foreground/35">
        {settingUpFree ? (
          <div role="status" className="space-y-1.5">
            <div className="flex items-center gap-2 text-sm font-medium text-card-foreground">
              <LoadingSpinner className="size-4 shrink-0" />
              <span>
                {t(
                  'components.onboarding.helper.freeStarterSettingUp',
                  'Setting up your free AI agent (no account needed)…'
                )}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {t(
                'components.onboarding.helper.freeStarterProgressHint',
                'Downloading once (about 15 to 30 seconds). No account or API key required.'
              )}
            </p>
          </div>
        ) : (
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-foreground">
              <Sparkles className="size-4" />
            </span>
            <div className="min-w-0 flex-1 space-y-2.5">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-card-foreground">
                    {t(
                      'components.onboarding.helper.startFreeNoAccount',
                      'Start free (no account)'
                    )}
                  </span>
                  <Badge variant="secondary">
                    {t('components.onboarding.zeroAgent.recommended', 'Recommended')}
                  </Badge>
                </div>
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t(
                    'components.onboarding.zeroAgent.freeDetail',
                    'Set up a ready-to-chat agent in one click. No account or API key needed.'
                  )}
                </p>
              </div>
              {freeStarter.error ? (
                <p role="alert" className="text-xs text-destructive">
                  {freeStarter.error}
                </p>
              ) : null}
              <div>
                <Button type="button" size="sm" disabled={busy} onClick={freeStarter.start}>
                  {freeStarter.status === 'error'
                    ? t('components.onboarding.helper.freeStarterRetry', 'Try again')
                    : t(
                        'components.onboarding.helper.startFreeNoAccount',
                        'Start free (no account)'
                      )}
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      <button
        type="button"
        disabled={busy || settingUpFree}
        onClick={onCopyPrompt}
        className={cn(
          'group flex w-full items-start gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-xs transition-colors',
          'hover:border-muted-foreground/35 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
          'disabled:pointer-events-none disabled:opacity-50 cursor-pointer'
        )}
      >
        <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground transition-colors group-hover:text-foreground">
          {copied ? <Check className="size-4 text-foreground" /> : <Copy className="size-4" />}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-card-foreground">
              {t('components.onboarding.zeroAgent.askOwnTitle', 'Ask your own agent')}
            </span>
            <span
              role="status"
              className={cn(
                'w-16 text-right text-xs font-medium transition-opacity',
                copied ? 'text-foreground opacity-100' : 'text-muted-foreground opacity-0'
              )}
            >
              {copied ? t('components.onboarding.zeroAgent.copied', 'Copied') : ''}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t(
              'components.onboarding.zeroAgent.askOwnDetail',
              'Copy a plain-English setup prompt to paste into Claude, ChatGPT, or any AI you already use.'
            )}
          </p>
        </div>
      </button>
    </>
  )
}
