import { useCallback, useEffect, useRef, useState } from 'react'
import { openCreatedBot } from '@/components/bots/bot-create-open'
import { track } from '@/diagnostics/telemetry/telemetry'
import { useBotsEnabled } from '@/lib/bot-catalog'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { OnboardingState } from '../../../../shared/onboarding/onboarding-state-types'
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
import { STEPS } from './use-onboarding-flow-types'
import { useOnboardingTools } from './use-onboarding-tools'
import { useOnboardingProject } from './use-onboarding-project'
import { useOnboardingSettingsGate } from './use-onboarding-settings-gate'

type AdvancedVia = 'button' | 'keyboard'

export function useOnboardingFlow(
  onboarding: OnboardingState,
  onOnboardingChange: (state: OnboardingState) => void
) {
  const settings = useAppStoreKey('settings')
  const { waitingForSettings, canNavigate } = useOnboardingSettingsGate(settings)
  const [stepIndex, setStepIndex] = useState(0)
  const [starting, setStarting] = useState(false)
  // Latched at once: `starting` commits too late to stop a held shortcut starting twice.
  const busyRef = useRef(false)
  const step = STEPS[stepIndex]
  const closeWith = useCloseWith({ onOnboardingChange })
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

  const project = useOnboardingProject(
    useCallback(() => {
      finishStep('button')
      setStepIndex(1)
    }, [finishStep])
  )
  const botsEnabled = useBotsEnabled() && onboardingBotsCanUse(project.project)
  const [pickedHelper, setHelper] = useState<OnboardingHelper | null>(null)
  const helper: OnboardingHelper =
    pickedHelper && (botsEnabled || !onboardingBotTemplate(pickedHelper))
      ? pickedHelper
      : botsEnabled
        ? 'bug-investigation'
        : 'chat'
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

  const once = async (run: () => Promise<unknown>): Promise<void> => {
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

  const canContinue =
    step.id === 'tools' ||
    (step.id === 'helper'
      ? agent !== null
      : step.id === 'task' && agent !== null && task.trim() !== '')

  const next = async (advancedVia: AdvancedVia = 'button'): Promise<void> => {
    if (!canContinue || !canNavigate()) {
      return
    }
    if (step.id === 'task') {
      await once(() => start(advancedVia))
      return
    }
    finishStep(advancedVia)
    setStepIndex(stepIndex + 1)
  }

  return {
    waitingForSettings,
    canNavigate,
    asksFirst: (settings?.nativeChatPermissionMode ?? 'ask') === 'ask',
    step,
    stepIndex,
    goTo: (index: number) => {
      if (canNavigate() && index <= stepIndex) {
        setStepIndex(index)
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
    /** Straight into the app, with the default agent open beside whatever was picked so far. */
    setUpLater: () =>
      once(async () => {
        const durationMs = takeStepDuration()
        if (!(await closeWith('completed', step.stepNumber, 'workspace'))) {
          return
        }
        track('onboarding_step_skipped', {
          step: step.stepNumber,
          value_kind: step.valueKind,
          duration_ms: durationMs,
          advanced_via: 'button'
        })
        if (agent) {
          await startOnboardingAgent(agent, project.project)
        }
      }),
    dismiss: (advancedVia: AdvancedVia) =>
      once(() =>
        closeWith('dismissed', step.stepNumber, undefined, {
          durationMs: takeStepDuration(),
          advancedVia
        })
      )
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
