import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { applyThemePreference } from '@/app-shell/appearance/atmosphere'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { activateAndRevealWorkspaceWithOutcome } from '@/lib/workspace/activation/worktree-activation'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { selectWorktreesByRepo } from '@/store/workspaces/catalog/workspace-record-fields'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { getRepoExecutionHostId } from '../../../../shared/execution-host/execution-host'
import type { OnboardingState } from '../../../../shared/onboarding/onboarding-state-types'
import { agentSurfaceSettingsUpdate } from './agent-surface-settings'
import { OnboardingFirstRunZeroAgent } from './OnboardingFirstRunZeroAgent'
import type { OnboardingThemeChoice } from './OnboardingGuidedSteps'
import { OnboardingLanguageLoading } from './OnboardingLanguageLoading'
import { startOnboardingAgent } from './onboarding-start'
import { useFoundProjects } from './use-found-projects'
import { useFreeStarterSetup } from './use-free-starter-setup'
import { clearUntouchedStarterWorkspaceOnDismiss } from './use-onboarding-flow'
import { notifyProgressSaveFailure, useCloseWith } from './use-onboarding-flow-persistence'
import { useOnboardingLanguageOffer } from './use-onboarding-language-offer'
import { useOnboardingProject } from './use-onboarding-project'
import { useOnboardingSettingsGate } from './use-onboarding-settings-gate'
import { useReadyAgents } from './use-ready-agents'

const DETECTION_FALLBACK_TIMEOUT_MS = 4000

async function runWithFinalizer(work: () => Promise<void>, onFinally: () => void): Promise<void> {
  try {
    await work()
  } finally {
    onFinally()
  }
}

/**
 * Guided 3-step first-run onboarding:
 * 1. Connect AI (auto-detects installed CLIs, offers 1-click free starter or inline install/accounts).
 * 2. Pick a project folder or skip to quick chat.
 * 3. Choose Charcoal Night / Sunlit Daylight / Match System and launch.
 */
export function OnboardingFreshFirstRun({
  onboarding,
  onOnboardingChange
}: {
  onboarding: OnboardingState
  onOnboardingChange: (state: OnboardingState) => void
}): React.JSX.Element {
  const settings = useAppStoreKey('settings')
  const { waitingForSettings, canNavigate } = useOnboardingSettingsGate(settings)
  const dialogOpen = useAppStoreKey('activeModal', (modal) => modal !== 'none')
  const languageOffer = useOnboardingLanguageOffer(onboarding.lastCompletedStep)
  const [languagePickerOpen, setLanguagePickerOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [detectionTimedOut, setDetectionTimedOut] = useState(false)
  const [pickedAgent, setPickedAgent] = useState<TuiAgent | null>(null)
  const [themeChoice, setThemeChoice] = useState<OnboardingThemeChoice>(
    settings?.theme === 'light' || settings?.theme === 'dark' ? settings.theme : 'system'
  )
  const startedAtRef = useRef(0)
  const busyRef = useRef(false)
  const closeWith = useCloseWith({ onOnboardingChange })
  const { agent, readyAgents, detecting, refreshAllAgents } = useReadyAgents({
    wakeWslDistro: true,
    autoRefresh: true
  })
  const foundProjects = useFoundProjects()
  const projectPicker = useOnboardingProject(() => {})
  const effectiveAgent = pickedAgent ?? agent

  useEffect(() => {
    startedAtRef.current = Date.now()
  }, [])

  useEffect(() => {
    if (!detecting) {
      return
    }
    const timer = window.setTimeout(() => setDetectionTimedOut(true), DETECTION_FALLBACK_TIMEOUT_MS)
    return () => window.clearTimeout(timer)
  }, [detecting])

  const completeSetup = useCallback(
    async (chosenAgent: TuiAgent | null): Promise<void> => {
      if (busyRef.current) {
        return
      }
      busyRef.current = true
      setBusy(true)
      await runWithFinalizer(
        async () => {
          if (chosenAgent) {
            void appStoreActions.updateSettings({ defaultTuiAgent: chosenAgent })
          }
          appStoreActions.setContextualToursAutoEligible(false)
          const closed = await closeWith('completed', 4, 'workspace', undefined, true)
          if (closed) {
            if (projectPicker.project) {
              const host = getRepoExecutionHostId(projectPicker.project)
              await appStoreActions.fetchWorktrees(
                projectPicker.project.id,
                host ? { executionHostId: host } : undefined
              )
              const state = useAppStore.getState()
              const worktrees = (
                selectWorktreesByRepo(state)[projectPicker.project.id] ?? []
              ).filter((worktree) => !worktree.hostId || worktree.hostId === host)
              const worktreeId =
                (worktrees.find((worktree) => worktree.isMainWorktree) ?? worktrees[0])?.id ?? null
              if (worktreeId) {
                activateAndRevealWorkspaceWithOutcome(worktreeId, {
                  executionHostId: host,
                  sidebarRevealBehavior: 'auto'
                })
              }
            } else {
              clearUntouchedStarterWorkspaceOnDismiss()
            }
          }
        },
        () => {
          busyRef.current = false
          setBusy(false)
        }
      )
    },
    [closeWith, projectPicker.project]
  )

  const completeAndStartChat = useCallback(
    async (chosenAgent: TuiAgent): Promise<void> => {
      if (busyRef.current) {
        return
      }
      busyRef.current = true
      setBusy(true)
      await runWithFinalizer(
        async () => {
          try {
            await appStoreActions.updateSettingsOrThrow({
              ...agentSurfaceSettingsUpdate(settings, 'chat'),
              defaultTuiAgent: chosenAgent
            })
          } catch {
            notifyProgressSaveFailure()
            return
          }
          appStoreActions.setContextualToursAutoEligible(false)
          if (!(await closeWith('completed', 4, 'workspace', undefined, true))) {
            return
          }
          await startOnboardingAgent(chosenAgent, projectPicker.project)
        },
        () => {
          busyRef.current = false
          setBusy(false)
        }
      )
    },
    [closeWith, projectPicker.project, settings]
  )

  const rawFreeStarter = useFreeStarterSetup({
    refreshAgents: refreshAllAgents,
    onReady: (readyAgent) => {
      void completeAndStartChat(readyAgent)
    }
  })

  const freeStarter = useMemo(() => rawFreeStarter, [rawFreeStarter])

  const dismissOnboarding = useCallback(
    async (advancedVia: 'button' | 'keyboard'): Promise<void> => {
      if (!canNavigate() || busyRef.current) {
        return
      }
      busyRef.current = true
      setBusy(true)
      await runWithFinalizer(
        async () => {
          const durationMs =
            startedAtRef.current > 0 ? Math.max(0, Date.now() - startedAtRef.current) : 0
          if (
            !(await closeWith('dismissed', 1, undefined, {
              durationMs,
              advancedVia
            }))
          ) {
            return
          }
          clearUntouchedStarterWorkspaceOnDismiss()
        },
        () => {
          busyRef.current = false
          setBusy(false)
        }
      )
    },
    [canNavigate, closeWith]
  )

  const openAccountsSettings = useCallback(async (): Promise<void> => {
    if (!canNavigate() || busyRef.current) {
      return
    }
    busyRef.current = true
    setBusy(true)
    await runWithFinalizer(
      async () => {
        const durationMs =
          startedAtRef.current > 0 ? Math.max(0, Date.now() - startedAtRef.current) : 0
        if (
          !(await closeWith('dismissed', 1, undefined, {
            durationMs,
            advancedVia: 'button'
          }))
        ) {
          return
        }
        appStoreActions.openSettingsTarget({ pane: 'accounts', repoId: null })
        appStoreActions.openSettingsPage()
      },
      () => {
        busyRef.current = false
        setBusy(false)
      }
    )
  }, [canNavigate, closeWith])

  const handleSelectTheme = useCallback((choice: OnboardingThemeChoice): void => {
    setThemeChoice(choice)
    applyThemePreference(choice, appStoreActions.updateSettings)
  }, [])

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (dialogOpen || languagePickerOpen || isImeOwnedKeyboardEvent(event)) {
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      void dismissOnboarding('keyboard')
    }
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent): void => onKeyDown(event)
    addAppKeyListener('keydown', listener)
    return () => removeAppKeyListener('keydown', listener)
  }, [])

  if (waitingForSettings || (detecting && !detectionTimedOut)) {
    return <OnboardingLanguageLoading />
  }

  return (
    <OnboardingFirstRunZeroAgent
      dialogOpen={dialogOpen}
      languageOffer={languageOffer}
      languagePickerOpen={languagePickerOpen}
      onLanguagePickerOpenChange={setLanguagePickerOpen}
      freeStarter={freeStarter}
      detectedAgents={readyAgents}
      selectedAgent={effectiveAgent}
      onPickAgent={setPickedAgent}
      foundProjects={foundProjects}
      existingProjects={projectPicker.projects}
      selectedProject={projectPicker.project}
      addingProject={projectPicker.adding}
      onPickFoundProject={(found) => void projectPicker.pickFound(found)}
      onPickExistingProject={(repo) => projectPicker.pick(repo)}
      onOpenFolder={() => void projectPicker.openFolder()}
      onAddOtherProject={projectPicker.addOther}
      themeChoice={themeChoice}
      onSelectTheme={handleSelectTheme}
      busy={busy}
      onSelectInstalledAgent={(picked) => setPickedAgent(picked)}
      onCheckAgain={() => void refreshAllAgents()}
      onOpenAccountsSettings={() => void openAccountsSettings()}
      onFinish={() =>
        void (effectiveAgent ? completeAndStartChat(effectiveAgent) : completeSetup(null))
      }
      onSkip={() => void dismissOnboarding('button')}
    />
  )
}
