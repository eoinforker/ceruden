import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { isImeOwnedKeyboardEvent } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type { OnboardingState } from '../../../../shared/onboarding/onboarding-state-types'
import { agentSurfaceSettingsUpdate } from './agent-surface-settings'
import { OnboardingFirstRunZeroAgent } from './OnboardingFirstRunZeroAgent'
import { OnboardingLanguageLoading } from './OnboardingLanguageLoading'
import { startOnboardingAgent } from './onboarding-start'
import { useFreeStarterSetup } from './use-free-starter-setup'
import { clearUntouchedStarterWorkspaceOnDismiss } from './use-onboarding-flow'
import { notifyProgressSaveFailure, useCloseWith } from './use-onboarding-flow-persistence'
import { useOnboardingLanguageOffer } from './use-onboarding-language-offer'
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
 * Fresh first-run gate:
 * - Pro fast path: if >=1 coding agent is already detected, mark onboarding complete and drop straight to Landing.
 * - 0-agent first run: show one calm screen with Start free, Ask your own agent, Install/connect, and Skip for now.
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
  const startedAtRef = useRef(0)
  const autoSkippedRef = useRef(false)
  const freeStarterFlowRef = useRef(false)
  const busyRef = useRef(false)
  const closeWith = useCloseWith({ onOnboardingChange })
  const { agent, readyAgents, detecting, refreshAllAgents } = useReadyAgents({
    wakeWslDistro: true,
    autoRefresh: true
  })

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

  const completeAndDropToLanding = useCallback(
    async (pickedAgent: TuiAgent): Promise<void> => {
      if (busyRef.current) {
        return
      }
      busyRef.current = true
      setBusy(true)
      await runWithFinalizer(
        async () => {
          if (!settings?.defaultTuiAgent) {
            void appStoreActions.updateSettings({ defaultTuiAgent: pickedAgent })
          }
          const closed = await closeWith('completed', 4, 'workspace', undefined, true)
          if (closed) {
            clearUntouchedStarterWorkspaceOnDismiss()
          }
        },
        () => {
          busyRef.current = false
          setBusy(false)
        }
      )
    },
    [closeWith, settings?.defaultTuiAgent]
  )

  const completeAndStartChat = useCallback(
    async (pickedAgent: TuiAgent): Promise<void> => {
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
              defaultTuiAgent: pickedAgent
            })
          } catch {
            notifyProgressSaveFailure()
            return
          }
          appStoreActions.setContextualToursAutoEligible(false)
          if (!(await closeWith('completed', 4, 'workspace', undefined, true))) {
            return
          }
          await startOnboardingAgent(pickedAgent, null)
        },
        () => {
          busyRef.current = false
          setBusy(false)
        }
      )
    },
    [closeWith, settings]
  )

  const rawFreeStarter = useFreeStarterSetup({
    refreshAgents: refreshAllAgents,
    onReady: (readyAgent) => {
      void completeAndStartChat(readyAgent)
    }
  })

  const startFreeStarter = useCallback(() => {
    freeStarterFlowRef.current = true
    rawFreeStarter.start()
  }, [rawFreeStarter])

  const freeStarter = useMemo(
    () => ({
      ...rawFreeStarter,
      start: startFreeStarter
    }),
    [rawFreeStarter, startFreeStarter]
  )

  // Pro fast path: once detection finds >=1 ready coding agent on a fresh profile, skip the wizard automatically.
  const triggerProFastPath = useEffectEvent((detectedAgent: TuiAgent) => {
    void completeAndDropToLanding(detectedAgent)
  })
  useEffect(() => {
    if (
      waitingForSettings ||
      autoSkippedRef.current ||
      freeStarterFlowRef.current ||
      rawFreeStarter.status === 'setting_up' ||
      !agent ||
      readyAgents.length === 0
    ) {
      return
    }
    autoSkippedRef.current = true
    triggerProFastPath(agent)
  }, [agent, rawFreeStarter.status, readyAgents.length, waitingForSettings])

  const dismissZeroAgent = useCallback(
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

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (dialogOpen || languagePickerOpen || isImeOwnedKeyboardEvent(event)) {
      return
    }
    if (event.key === 'Escape') {
      event.preventDefault()
      void dismissZeroAgent('keyboard')
    }
  })
  useEffect(() => {
    const listener = (event: KeyboardEvent): void => onKeyDown(event)
    addAppKeyListener('keydown', listener)
    return () => removeAppKeyListener('keydown', listener)
  }, [])

  // Hold a calm blank screen while preflight detection resolves or the pro fast path completes.
  if (
    waitingForSettings ||
    (detecting && !detectionTimedOut) ||
    (readyAgents.length > 0 && rawFreeStarter.status !== 'setting_up')
  ) {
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
      busy={busy}
      onSelectInstalledAgent={(picked) => void completeAndDropToLanding(picked)}
      onCheckAgain={() => void refreshAllAgents()}
      onOpenAccountsSettings={() => void openAccountsSettings()}
      onSkip={() => void dismissZeroAgent('button')}
    />
  )
}
