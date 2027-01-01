import { useEffect, useEffectEvent, useState } from 'react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { isScreenSubmitShortcut } from '@/lib/keyboard/screen-submit-shortcut'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { OnboardingState } from '../../../../shared/onboarding/onboarding-state-types'
import { OnboardingFooter } from './OnboardingFooter'
import { OnboardingFreshFirstRun } from './OnboardingFreshFirstRun'
import { OnboardingHelperStep } from './OnboardingHelperStep'
import { OnboardingLanguageLoading } from './OnboardingLanguageLoading'
import { OnboardingLanguageSwitcher } from './OnboardingLanguageSwitcher'
import { OnboardingProjectStep } from './OnboardingProjectStep'
import { OnboardingSkipConfirmationDialog } from './OnboardingSkipConfirmationDialog'
import { OnboardingStepper } from './OnboardingStepper'
import { OnboardingToolsStep } from './OnboardingToolsStep'
import { OnboardingTaskStep } from './OnboardingTaskStep'
import { CerudenMark } from '../studio/CerudenMark'
import type { FoundProject } from './found-projects'
import { OnboardingPreview } from './OnboardingPreview'
import { onboardingStepCopy } from './onboarding-step-copy'
import { clearOnboardingManualReopen, isFreshFirstRunOnboarding } from './show-onboarding-event'
import { useOnboardingFlow } from './use-onboarding-flow'
import { useOnboardingLanguageOffer } from './use-onboarding-language-offer'

function focusOnMount(heading: HTMLHeadingElement | null): void {
  heading?.focus({ preventScroll: true })
}

const PREVIEW_PROJECTS = 6
const PREVIEW_CHATS = 7

function previewProjects(
  project: Repo | null,
  projects: readonly Repo[],
  found: readonly FoundProject[]
) {
  const names = [project, ...projects].flatMap((repo) => (repo ? [repo.displayName] : []))
  return {
    projectNames: [...new Set([...names, ...found.map((entry) => entry.name)])].slice(
      0,
      PREVIEW_PROJECTS
    ),
    pickedName: project?.displayName ?? null,
    chats: found
      .flatMap((entry) => entry.chats)
      .toSorted((a, b) => b.at - a.at)
      .slice(0, PREVIEW_CHATS)
  }
}

/** Full multi-step Setup Wizard, available anytime from the Help menu. */
function OnboardingSetupWizard({
  onboarding,
  onOnboardingChange
}: {
  onboarding: OnboardingState
  onOnboardingChange: (state: OnboardingState) => void
}): React.JSX.Element {
  const t = useTranslate()
  const flow = useOnboardingFlow(onboarding, onOnboardingChange)
  const { step, waitingForSettings } = flow
  // Add Project and its confirmations open over setup, at the usual dialog layer.
  const dialogOpen = useAppStoreKey('activeModal', (modal) => modal !== 'none')
  const languageOffer = useOnboardingLanguageOffer(onboarding.lastCompletedStep)
  const [languagePickerOpen, setLanguagePickerOpen] = useState(false)
  const [skipTrigger, setSkipTrigger] = useState<'button' | 'keyboard' | null>(null)
  const skipConfirmOpen = skipTrigger !== null
  if (waitingForSettings && (skipConfirmOpen || languagePickerOpen)) {
    setSkipTrigger(null)
    setLanguagePickerOpen(false)
  }
  const [toolOpen, setToolOpen] = useState(false)
  const covered = dialogOpen || toolOpen || languagePickerOpen || skipConfirmOpen
  const copy = onboardingStepCopy(t, step.id, flow.botsEnabled)

  useEffect(() => () => clearOnboardingManualReopen(), [])

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (covered || isImeOwnedKeyboardEvent(event)) {
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      if (flow.canNavigate() && !flow.starting) {
        setSkipTrigger('keyboard')
      }
    } else if (isScreenSubmitShortcut(event)) {
      event.preventDefault()
      void flow.next('keyboard')
    }
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent): void => onKeyDown(event)
    addAppKeyListener('keydown', listener)
    return () => removeAppKeyListener('keydown', listener)
  }, [])

  if (waitingForSettings) {
    return <OnboardingLanguageLoading />
  }

  const primaryAction =
    step.id === 'project' && !flow.project.hasSelection
      ? null
      : {
          label:
            step.id === 'task'
              ? t('components.onboarding.flow.actions.start', 'Start')
              : step.id === 'tools' && !flow.tools.hasConnectedTool
                ? t('components.onboarding.flow.actions.skipForNow', 'Skip for now')
                : t('components.onboarding.flow.actions.continue', 'Continue'),
          disabled: !flow.canContinue,
          onClick: () => void flow.next()
        }

  return (
    <div
      className={cn(
        'fixed inset-0 flex bg-background text-foreground',
        dialogOpen || toolOpen ? 'z-40' : 'z-[100]'
      )}
      data-onboarding-overlay
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={t('auto.components.onboarding.OnboardingFlow.277ba45540', 'Ceruden onboarding')}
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
            onOpenChange={setLanguagePickerOpen}
          />
        </header>
        <div className="scrollbar-sleek flex min-h-0 flex-1 flex-col overflow-y-auto">
          <div className="mx-auto my-auto flex w-full max-w-lg shrink-0 flex-col gap-8 px-6 py-8">
            <div className="space-y-5">
              <OnboardingStepper
                steps={flow.steps}
                stepIndex={flow.stepIndex}
                disabled={flow.starting}
                onJump={flow.goTo}
              />
              <div className="space-y-1.5">
                <h1
                  key={step.id}
                  ref={focusOnMount}
                  tabIndex={-1}
                  className="text-3xl font-semibold tracking-tight text-balance outline-none"
                >
                  {copy.title}
                </h1>
                <p className="text-sm text-muted-foreground">{copy.subtitle}</p>
              </div>
            </div>
            <div
              key={step.id}
              className="animate-in duration-300 fade-in slide-in-from-bottom-2 motion-reduce:animate-none"
            >
              {step.id === 'project' ? (
                <OnboardingProjectStep
                  project={flow.project.project}
                  startedFresh={flow.project.startedFresh}
                  projects={flow.project.projects}
                  adding={flow.project.adding}
                  found={flow.found}
                  onPick={flow.project.pick}
                  onPickFound={(entry) => void flow.project.pickFound(entry)}
                  onStartFresh={() => flow.project.pick(null)}
                  onOpenFolder={() => void flow.project.openFolder()}
                  onAddOther={flow.project.addOther}
                />
              ) : step.id === 'tools' ? (
                <OnboardingToolsStep
                  tools={flow.tools.tools}
                  servers={flow.tools.servers}
                  onDialogChange={setToolOpen}
                />
              ) : step.id === 'helper' ? (
                <OnboardingHelperStep
                  helper={flow.helper}
                  botsEnabled={flow.botsEnabled}
                  choice={flow.choice}
                  asksFirst={flow.asksFirst}
                  onHelperChange={flow.setHelper}
                  onOpenAccountsSettings={() => void flow.openAccountsSettings()}
                />
              ) : (
                <OnboardingTaskStep
                  suggestions={flow.suggestions}
                  task={flow.task}
                  onTaskChange={flow.setTask}
                />
              )}
            </div>
            <OnboardingFooter
              busy={flow.starting || flow.project.adding}
              primary={primaryAction}
              onBack={flow.stepIndex > 0 ? () => flow.goTo(flow.stepIndex - 1) : null}
              onSetUpLater={() => {
                if (flow.canNavigate() && !flow.starting) {
                  setSkipTrigger('button')
                }
              }}
            />
          </div>
        </div>
      </section>
      <OnboardingPreview
        step={step.id}
        helper={flow.helper}
        agent={flow.choice.agent}
        asksFirst={flow.asksFirst}
        {...previewProjects(flow.project.project, flow.project.projects, flow.found ?? [])}
        tools={flow.tools.tools}
        task={flow.task}
      />
      <OnboardingSkipConfirmationDialog
        open={skipConfirmOpen}
        onOpenChange={(open) => {
          if (!open) {
            setSkipTrigger(null)
          }
        }}
        onSkip={() => {
          const trigger = skipTrigger ?? 'button'
          setSkipTrigger(null)
          void flow.dismiss(trigger)
        }}
      />
    </div>
  )
}

/** First-run setup: zero-wizard fast path for pros, 1-screen setup for 0-agent users, full wizard on manual reopen. */
export default function OnboardingFlow({
  onboarding,
  onOnboardingChange
}: {
  onboarding: OnboardingState
  onOnboardingChange: (state: OnboardingState) => void
}): React.JSX.Element {
  const [freshFirstRun] = useState(() => isFreshFirstRunOnboarding(onboarding))
  if (freshFirstRun) {
    return (
      <OnboardingFreshFirstRun onboarding={onboarding} onOnboardingChange={onOnboardingChange} />
    )
  }
  return <OnboardingSetupWizard onboarding={onboarding} onOnboardingChange={onOnboardingChange} />
}
