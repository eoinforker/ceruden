import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { openCreatedBot } from '@/components/bots/bot-create-open'
import { track } from '@/diagnostics/telemetry/telemetry'
import { isStarterProject } from '@/lib/agent-session/launch/thread-place'
import { useBotsEnabled } from '@/lib/bot-catalog'
import { useAppStore } from '@/store'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { OnboardingState } from '../../../../shared/onboarding/onboarding-state-types'
import { splitWorktreeId } from '../../../../shared/worktree/id'
import { agentSurfaceSettingsUpdate } from './agent-surface-settings'
import {
  onboardingBotTemplate,
  onboardingTasks,
  type OnboardingHelper
} from './onboarding-first-tasks'
import { createOnboardingBot, onboardingBotsCanUse, startOnboardingAgent } from './onboarding-start'
import { useFoundProjects } from './use-found-projects'
import { useOnboardingAgentChoice } from './use-onboarding-agent-choice'
import { notifyProgressSaveFailure, useCloseWith } from './use-onboarding-flow-persistence'
import { STEPS, type StepId } from './use-onboarding-flow-types'
import { useOnboardingTools } from './use-onboarding-tools'
import { useOnboardingProject } from './use-onboarding-project'
import { useOnboardingSettingsGate } from './use-onboarding-settings-gate'

type AdvancedVia = 'button' | 'keyboard'

const STEPS_WITHOUT_TOOLS = STEPS.filter((entry) => entry.id !== 'tools')

/** Skipping first-run onboarding should land on Landing, not an untouched starter bash shell. */
export function clearUntouchedStarterWorkspaceOnDismiss(): void {
  const state = useAppStore.getState()
  const activeWorktreeId = state.activeWorktreeId
  if (!activeWorktreeId) {
    return
  }
  const repoId = splitWorktreeId(activeWorktreeId)?.repoId
  const activeRepo = repoId ? state.repos.find((entry) => entry.id === repoId) : undefined
  if (!activeRepo || !isStarterProject(activeRepo)) {
    return
  }
  const unifiedTabs = state.unifiedTabsByWorktree[activeWorktreeId] ?? []
  const terminalTabs = state.tabsByWorktree[activeWorktreeId] ?? []
  const hasUserNonTerminalTab = unifiedTabs.some((tab) => tab.contentType !== 'terminal')
  const hasAgentTerminalTab = terminalTabs.some((tab) => Boolean(tab.launchAgent))
  if (hasUserNonTerminalTab || hasAgentTerminalTab || terminalTabs.length > 1) {
    return
  }
  for (const tab of terminalTabs) {
    appStoreActions.closeTab(tab.id, { recordInteraction: false, reason: 'cleanup' })
  }
  appStoreActions.setActiveWorktree(null)
}

async function runOnboardingOnce(
  canNavigate: () => boolean,
  busyRef: { current: boolean },
  setStarting: (value: boolean) => void,
  run: () => Promise<unknown>
): Promise<void> {
  if (!canNavigate() || busyRef.current) {
    return
  }
  busyRef.current = true
  setStarting(true)
  try {
    await run()
  } catch {
    notifyProgressSaveFailure()
  } finally {
    busyRef.current = false
    setStarting(false)
  }
}

export function useOnboardingFlow(
  onboarding: OnboardingState,
  onOnboardingChange: (state: OnboardingState) => void
) {
  const settings = useAppStoreKey('settings')
  const { waitingForSettings, canNavigate } = useOnboardingSettingsGate(settings)
  const [stepId, setStepId] = useState<StepId>('project')
  const [starting, setStarting] = useState(false)
  // Latched at once: `starting` commits too late to stop a held shortcut starting twice.
  const busyRef = useRef(false)
  const closeWith = useCloseWith({ onOnboardingChange })
  const finishStepRef = useRef<(advancedVia: AdvancedVia) => void>(() => {})

  const project = useOnboardingProject(
    useCallback((pickedRepo) => {
      finishStepRef.current('button')
      setStepId(pickedRepo === null ? 'helper' : 'tools')
    }, [])
  )

  const visibleSteps = useMemo(
    () => (project.startedFresh ? STEPS_WITHOUT_TOOLS : STEPS),
    [project.startedFresh]
  )
  const stepIndex = Math.max(
    0,
    visibleSteps.findIndex((entry) => entry.id === stepId)
  )
  const step = visibleSteps[stepIndex]
  const takeStepDuration = useOnboardingStepTelemetry(step, waitingForSettings)

  const finishStep = useCallback(
    (advancedVia: AdvancedVia) =>
      track('onboarding_step_completed', {
        step: step.stepNumber,
        value_kind: step.valueKind,
        duration_ms: takeStepDuration(),
        advanced_via: advancedVia
      }),
    [step, takeStepDuration]
  )
  useEffect(() => {
    finishStepRef.current = finishStep
  }, [finishStep])

  const botsEnabled = useBotsEnabled() && onboardingBotsCanUse(project.project)
  const [pickedHelper, setHelper] = useState<OnboardingHelper | null>(null)
  const helper: OnboardingHelper =
    pickedHelper && (botsEnabled || !onboardingBotTemplate(pickedHelper)) ? pickedHelper : 'chat'
  const choice = useOnboardingAgentChoice(helper)
  const { agent } = choice
  const [ownTask, setTask] = useState<string | null>(null)
  const found = useFoundProjects()
  const pickedFound = found?.find((entry) => entry.path === project.project?.path)
  const suggestions = onboardingTasks(helper, project.project !== null, pickedFound?.lastTitle)
  const tools = useOnboardingTools(project.project)
  const task = ownTask ?? suggestions[0]

  const firstRun = !onboarding.checklist.choseAgent

  const start = async (advancedVia: AdvancedVia): Promise<void> => {
    if (!agent || !task.trim()) {
      return
    }
    const template = onboardingBotTemplate(helper)
    // A bot says nothing about how other chats should open, except on a first run.
    if (firstRun || !template) {
      try {
        await appStoreActions.updateSettingsOrThrow({
          ...agentSurfaceSettingsUpdate(settings, helper === 'terminal' ? 'terminal' : 'chat'),
          defaultTuiAgent: agent
        })
      } catch {
        notifyProgressSaveFailure()
        return
      }
    }
    const bot =
      template && project.project
        ? await createOnboardingBot(template, agent, project.project, task.trim(), tools.connected)
        : null
    if (template && !bot) {
      return
    }
    // They're already at work; guided tours would talk over the first answer.
    appStoreActions.setContextualToursAutoEligible(false)
    if (!(await closeWith('completed', 4, 'workspace', undefined, true))) {
      return
    }
    finishStep(advancedVia)
    await (bot ? openCreatedBot(bot) : startOnboardingAgent(agent, project.project, task.trim()))
  }

  const once = (run: () => Promise<unknown>): Promise<void> =>
    runOnboardingOnce(canNavigate, busyRef, setStarting, run)

  const canContinue =
    step.id === 'project'
      ? project.hasSelection
      : step.id === 'tools'
        ? true
        : step.id === 'helper'
          ? agent !== null
          : step.id === 'task' && agent !== null && task.trim() !== ''

  const next = async (advancedVia: AdvancedVia = 'button'): Promise<void> => {
    if (!canContinue || !canNavigate()) {
      return
    }
    if (step.id === 'task') {
      await once(() => start(advancedVia))
      return
    }
    finishStep(advancedVia)
    const nextStep = visibleSteps[stepIndex + 1]
    if (nextStep) {
      setStepId(nextStep.id)
    }
  }

  const dismiss = (advancedVia: AdvancedVia) =>
    once(async () => {
      if (
        !(await closeWith('dismissed', step.stepNumber, undefined, {
          durationMs: takeStepDuration(),
          advancedVia
        }))
      ) {
        return
      }
      clearUntouchedStarterWorkspaceOnDismiss()
    })

  return {
    waitingForSettings,
    canNavigate,
    asksFirst: (settings?.nativeChatPermissionMode ?? 'ask') === 'ask',
    steps: visibleSteps,
    step,
    stepIndex,
    goTo: (index: number) => {
      const target = visibleSteps[index]
      if (canNavigate() && target && index <= stepIndex) {
        setStepId(target.id)
      }
    },
    project,
    botsEnabled,
    helper,
    setHelper: (picked: OnboardingHelper) => {
      setHelper(picked)
      setTask(null)
    },
    choice,
    found,
    tools,
    suggestions,
    task,
    setTask,
    starting,
    canContinue,
    next,
    /** Closes setup without launching an agent in the background. */
    setUpLater: () => dismiss('button'),
    dismiss,
    openAccountsSettings: () =>
      once(async () => {
        if (
          !(await closeWith('dismissed', step.stepNumber, undefined, {
            durationMs: takeStepDuration(),
            advancedVia: 'button'
          }))
        ) {
          return
        }
        appStoreActions.openSettingsTarget({ pane: 'accounts', repoId: null })
        appStoreActions.openSettingsPage()
      })
  }
}

function useOnboardingStepTelemetry(
  step: (typeof STEPS)[number],
  waitingForSettings: boolean
): () => number {
  const startedAt = useRef(0)
  const viewed = useRef<string | null>(null)
  useEffect(() => {
    if (waitingForSettings || viewed.current === step.id) {
      return
    }
    if (viewed.current === null) {
      track('onboarding_started', {})
    }
    viewed.current = step.id
    startedAt.current = Date.now()
    track('onboarding_step_viewed', { step: step.stepNumber, value_kind: step.valueKind })
  }, [step, waitingForSettings])
  return useCallback(() => Math.max(0, Date.now() - startedAt.current), [])
}
