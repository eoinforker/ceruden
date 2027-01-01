import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronRight, Copy, Download, Sparkles } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { CerudenMark } from '../studio/CerudenMark'
import { ONBOARDING_SETUP_AGENTS, setupAgentLabel } from './onboarding-agent-setup-catalog'
import { OnboardingAgentSetupPanel } from './OnboardingAgentSetupPanel'
import { OnboardingLanguageSwitcher } from './OnboardingLanguageSwitcher'
import type { FreeStarterController } from './use-free-starter-setup'
import type { OnboardingLanguageOffer } from './use-onboarding-language-offer'

export const ASK_YOUR_OWN_AGENT_PROMPT =
  'I just installed Ceruden (a desktop workspace for AI coding agents) and I want to install and sign in to a coding agent CLI on my computer, such as Claude Code, Codex, Gemini CLI, or OpenCode. Ask which operating system and AI subscription I have, then give me the exact step-by-step terminal commands to install it and verify it works.'

const COPIED_RESET_MS = 2500

function focusOnMount(heading: HTMLHeadingElement | null): void {
  heading?.focus({ preventScroll: true })
}

async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // Fall back to execCommand below when clipboard API is unavailable.
  }
  try {
    const area = document.createElement('textarea')
    area.value = text
    area.setAttribute('readonly', '')
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.appendChild(area)
    area.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(area)
    return ok
  } catch {
    return false
  }
}

export function OnboardingFirstRunZeroAgent({
  dialogOpen,
  languageOffer,
  languagePickerOpen,
  onLanguagePickerOpenChange,
  freeStarter,
  detectedAgents,
  busy,
  onSelectInstalledAgent,
  onCheckAgain,
  onOpenAccountsSettings,
  onSkip
}: {
  dialogOpen: boolean
  languageOffer: OnboardingLanguageOffer | null
  languagePickerOpen: boolean
  onLanguagePickerOpenChange: (open: boolean) => void
  freeStarter: FreeStarterController
  detectedAgents: readonly TuiAgent[]
  busy: boolean
  onSelectInstalledAgent: (agent: TuiAgent) => void
  onCheckAgain: () => void
  onOpenAccountsSettings: () => void
  onSkip: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [copied, setCopied] = useState(false)
  const [installOpen, setInstallOpen] = useState(false)
  const copiedTimerRef = useRef<number | null>(null)
  const settingUpFree = freeStarter.status === 'setting_up'

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current)
      }
    }
  }, [])

  const handleCopyPrompt = (): void => {
    void copyTextToClipboard(ASK_YOUR_OWN_AGENT_PROMPT).then((ok) => {
      if (!ok) {
        return
      }
      setCopied(true)
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current)
      }
      copiedTimerRef.current = window.setTimeout(() => {
        setCopied(false)
        copiedTimerRef.current = null
      }, COPIED_RESET_MS)
    })
  }

  return (
    <div
      className={cn(
        'fixed inset-0 flex bg-background text-foreground',
        dialogOpen ? 'z-40' : 'z-[100]'
      )}
      data-onboarding-overlay
      data-onboarding-zero-agent=""
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={t('components.onboarding.zeroAgent.ariaLabel', 'Get started with an agent')}
        data-onboarding-modal
        className="relative flex min-w-0 flex-1 flex-col overflow-hidden"
      >
        <div
          className="absolute inset-x-0 top-0 h-8"
          style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
        />
        <header className="flex shrink-0 items-center justify-between gap-3 px-10 pt-11 pb-2">
          <CerudenMark className="size-6" />
          <OnboardingLanguageSwitcher
            offer={languageOffer}
            open={languagePickerOpen}
            onOpenChange={onLanguagePickerOpenChange}
          />
        </header>

        <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="mx-auto my-auto flex w-full max-w-lg shrink-0 flex-col gap-6 px-6 py-8">
            <div className="flex flex-col items-center gap-3 text-center">
              <div
                className="flex items-center justify-center gap-2"
                aria-label={t(
                  'components.onboarding.zeroAgent.supportedAgents',
                  'Supported agents'
                )}
              >
                {ONBOARDING_SETUP_AGENTS.map((entry) => (
                  <span
                    key={entry.id}
                    title={setupAgentLabel(entry.id, t)}
                    className="flex size-9 items-center justify-center rounded-lg border border-border bg-card shadow-xs"
                  >
                    <AgentIcon agent={entry.id} size={18} />
                  </span>
                ))}
              </div>
              <div className="space-y-1.5">
                <h1
                  ref={focusOnMount}
                  tabIndex={-1}
                  className="text-3xl font-semibold tracking-tight text-balance outline-none"
                >
                  {t('components.onboarding.zeroAgent.title', "Let's get you an agent")}
                </h1>
                <p className="text-sm text-muted-foreground">
                  {t(
                    'components.onboarding.zeroAgent.subtitle',
                    'Pick the fastest way to start working in Ceruden.'
                  )}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-3">
              {/* Card 1: 1-click free starter */}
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

              {/* Card 2: Ask your own agent */}
              <button
                type="button"
                disabled={busy || settingUpFree}
                onClick={handleCopyPrompt}
                className={cn(
                  'group flex w-full items-start gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-xs transition-colors',
                  'hover:border-muted-foreground/35 hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                  'disabled:pointer-events-none disabled:opacity-50 cursor-pointer'
                )}
              >
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground transition-colors group-hover:text-foreground">
                  {copied ? (
                    <Check className="size-4 text-foreground" />
                  ) : (
                    <Copy className="size-4" />
                  )}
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

              {/* Card 3: Install or connect an agent */}
              <div className="rounded-xl border border-border bg-card shadow-xs transition-colors hover:border-muted-foreground/35">
                <button
                  type="button"
                  disabled={busy || settingUpFree}
                  aria-expanded={installOpen}
                  onClick={() => setInstallOpen((open) => !open)}
                  className={cn(
                    'group flex w-full items-start gap-3 rounded-xl p-4 text-left transition-colors',
                    'hover:bg-accent/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    'disabled:pointer-events-none disabled:opacity-50 cursor-pointer'
                  )}
                >
                  <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/50 text-muted-foreground transition-colors group-hover:text-foreground">
                    <Download className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-card-foreground">
                        {t(
                          'components.onboarding.zeroAgent.installTitle',
                          'Install or connect an agent'
                        )}
                      </span>
                      {installOpen ? (
                        <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
                      ) : (
                        <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                      )}
                    </div>
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {t(
                        'components.onboarding.zeroAgent.installDetail',
                        'Install Claude Code, Codex, Antigravity, Gemini, Grok, or OpenCode inside Ceruden, or connect an account.'
                      )}
                    </p>
                  </div>
                </button>
                {installOpen ? (
                  <div className="border-t border-border/60 px-4 pt-3 pb-4">
                    <OnboardingAgentSetupPanel
                      hideFreeStarter
                      hideLead
                      activeAgent={null}
                      detectedAgents={detectedAgents}
                      onSelectAgent={onSelectInstalledAgent}
                      onCheckAgain={onCheckAgain}
                      onOpenAccountsSettings={onOpenAccountsSettings}
                    />
                  </div>
                ) : null}
              </div>
            </div>

            <div className="flex justify-center pt-1">
              <Button
                type="button"
                variant="ghost-muted"
                size="sm"
                disabled={busy}
                onClick={onSkip}
              >
                {t('components.onboarding.zeroAgent.skipForNow', 'Skip for now')}
              </Button>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
