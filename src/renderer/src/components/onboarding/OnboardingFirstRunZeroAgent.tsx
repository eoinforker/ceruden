import { useEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Download } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type { Repo } from '../../../../shared/repository/repo-types'
import { CerudenMark } from '../studio/CerudenMark'
import type { FoundProject } from './found-projects'
import { ONBOARDING_SETUP_AGENTS, setupAgentLabel } from './onboarding-agent-setup-catalog'
import { OnboardingAgentSetupPanel } from './OnboardingAgentSetupPanel'
import {
  OnboardingLookStep,
  OnboardingProjectStep,
  OnboardingStepIndicator,
  type OnboardingThemeChoice
} from './OnboardingGuidedSteps'
import { OnboardingLanguageSwitcher } from './OnboardingLanguageSwitcher'
import {
  OnboardingDetectedAgentsCard,
  OnboardingZeroAgentStarterCards
} from './OnboardingStepOneCards'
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
  selectedAgent,
  onPickAgent,
  foundProjects,
  existingProjects,
  selectedProject,
  addingProject,
  onPickFoundProject,
  onPickExistingProject,
  onOpenFolder,
  onAddOtherProject,
  themeChoice,
  onSelectTheme,
  busy,
  onSelectInstalledAgent,
  onCheckAgain,
  onOpenAccountsSettings,
  onFinish,
  onSkip
}: {
  dialogOpen: boolean
  languageOffer: OnboardingLanguageOffer | null
  languagePickerOpen: boolean
  onLanguagePickerOpenChange: (open: boolean) => void
  freeStarter: FreeStarterController
  detectedAgents: readonly TuiAgent[]
  selectedAgent: TuiAgent | null
  onPickAgent: (agent: TuiAgent) => void
  foundProjects: readonly FoundProject[] | null
  existingProjects: readonly Repo[]
  selectedProject: Repo | null
  addingProject: boolean
  onPickFoundProject: (project: FoundProject) => void
  onPickExistingProject: (repo: Repo) => void
  onOpenFolder: () => void
  onAddOtherProject: () => void
  themeChoice: OnboardingThemeChoice
  onSelectTheme: (choice: OnboardingThemeChoice) => void
  busy: boolean
  onSelectInstalledAgent: (agent: TuiAgent) => void
  onCheckAgain: () => void
  onOpenAccountsSettings: () => void
  onFinish: () => void
  onSkip: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [copied, setCopied] = useState(false)
  const [installOpen, setInstallOpen] = useState(false)
  const copiedTimerRef = useRef<number | null>(null)
  const settingUpFree = freeStarter.status === 'setting_up'
  const hasDetectedAgents = detectedAgents.length > 0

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
        <header className="flex shrink-0 items-center justify-between gap-3 px-10 pt-10 pb-2">
          <CerudenMark className="size-6" />
          <OnboardingStepIndicator
            step={step}
            disabled={busy || settingUpFree}
            onSelectStep={setStep}
          />
          <div className="flex items-center gap-2">
            <OnboardingLanguageSwitcher
              offer={languageOffer}
              open={languagePickerOpen}
              onOpenChange={onLanguagePickerOpenChange}
            />
            <Button type="button" variant="ghost-muted" size="xs" disabled={busy} onClick={onSkip}>
              {t('components.onboarding.zeroAgent.skipForNow', 'Skip for now')}
            </Button>
          </div>
        </header>

        <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="mx-auto my-auto flex w-full max-w-xl shrink-0 flex-col gap-6 px-6 py-8">
            {step === 1 ? (
              <>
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
                      {hasDetectedAgents
                        ? t('components.onboarding.guided.welcomeTitle', 'Welcome to Ceruden')
                        : t('components.onboarding.zeroAgent.title', "Let's get you an agent")}
                    </h1>
                    <p className="text-sm text-muted-foreground">
                      {hasDetectedAgents
                        ? t(
                            'components.onboarding.guided.readyAgentsSubtitle',
                            'Pick your default AI agent below, or connect another provider anytime.'
                          )
                        : t(
                            'components.onboarding.zeroAgent.subtitle',
                            'Pick the fastest way to start working in Ceruden.'
                          )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-3">
                  {hasDetectedAgents ? (
                    <OnboardingDetectedAgentsCard
                      detectedAgents={detectedAgents}
                      selectedAgent={selectedAgent}
                      busy={busy}
                      onPickAgent={onPickAgent}
                      onOpenAccountsSettings={onOpenAccountsSettings}
                      onContinue={() => setStep(2)}
                    />
                  ) : (
                    <OnboardingZeroAgentStarterCards
                      freeStarter={freeStarter}
                      settingUpFree={settingUpFree}
                      busy={busy}
                      copied={copied}
                      onCopyPrompt={handleCopyPrompt}
                    />
                  )}

                  {/* Install or connect another agent */}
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
                            {hasDetectedAgents
                              ? t(
                                  'components.onboarding.guided.installAnotherTitle',
                                  'Install or connect another agent'
                                )
                              : t(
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
                          activeAgent={selectedAgent}
                          detectedAgents={detectedAgents}
                          onSelectAgent={(picked) => {
                            onSelectInstalledAgent(picked)
                            setStep(2)
                          }}
                          onCheckAgain={onCheckAgain}
                          onOpenAccountsSettings={onOpenAccountsSettings}
                        />
                      </div>
                    ) : null}
                  </div>
                </div>
              </>
            ) : step === 2 ? (
              <OnboardingProjectStep
                foundProjects={foundProjects}
                existingProjects={existingProjects}
                selectedProject={selectedProject}
                adding={addingProject}
                busy={busy}
                onPickFound={onPickFoundProject}
                onPickExisting={onPickExistingProject}
                onOpenFolder={onOpenFolder}
                onAddOther={onAddOtherProject}
                onBack={() => setStep(1)}
                onNext={() => setStep(3)}
              />
            ) : (
              <OnboardingLookStep
                themeChoice={themeChoice}
                busy={busy}
                onSelectTheme={onSelectTheme}
                onBack={() => setStep(2)}
                onFinish={onFinish}
              />
            )}
          </div>
        </div>
      </section>
    </div>
  )
}
