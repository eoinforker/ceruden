import { useCallback, useRef, useState } from 'react'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { track } from '@/diagnostics/telemetry/telemetry'
import {
  ONBOARDING_FINAL_STEP,
  ONBOARDING_FLOW_VERSION
} from '../../../../shared/onboarding/onboarding-defaults'
import type { EventProps } from '../../../../shared/telemetry/telemetry-event-classification'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import type { OnboardingState } from '../../../../shared/onboarding/onboarding-state-types'
import type { AgentChatPermissionMode } from '../../../../shared/agent-launch/permissions/agent-chat-permission-mode'
import type { StepNumber } from './use-onboarding-flow-types'

export function notifyProgressSaveFailure(): void {
  toast.error(
    translate(
      'auto.components.onboarding.use.onboarding.flow.52acfbef51',
      'Could not save progress'
    )
  )
}

/** Apply full access to chat defaults only after an explicit toggle; preserve custom modes as with agent arguments. */
export function onboardingChatPermissionSetting(
  current: AgentChatPermissionMode | undefined,
  yolo: boolean,
  chosen: boolean
): Partial<Pick<GlobalSettings, 'nativeChatPermissionMode'>> {
  return !chosen || current === 'accept-edits' || current === 'auto'
    ? {}
    : { nativeChatPermissionMode: yolo ? 'full-access' : 'ask' }
}

type CloseWithDeps = {
  onOnboardingChange: (state: OnboardingState) => void
}

export type DismissedExtras = {
  advancedVia: NonNullable<EventProps<'onboarding_dismissed'>['advanced_via']>
  durationMs: number
}

export function buildOnboardingDismissedPayload(
  lastStepReached: StepNumber,
  dismissedExtras?: DismissedExtras
): EventProps<'onboarding_dismissed'> {
  return {
    last_step: lastStepReached,
    ...(dismissedExtras
      ? {
          duration_ms: dismissedExtras.durationMs,
          advanced_via: dismissedExtras.advancedVia
        }
      : {})
  }
}

export function trackOnboardingDismissed(
  lastStepReached: StepNumber,
  dismissedExtras?: DismissedExtras
): void {
  track('onboarding_dismissed', buildOnboardingDismissedPayload(lastStepReached, dismissedExtras))
}

export function useCloseWith({ onOnboardingChange }: CloseWithDeps) {
  const [startedAt] = useState(() => Date.now())
  // First close wins across completion/dismissal during persistence, preventing duplicate writes and telemetry.
  const closedRef = useRef(false)
  return useCallback(
    async (
      outcome: 'completed' | 'dismissed',
      lastStepReached: StepNumber,
      completedPath?: 'add_project_modal' | 'workspace',
      dismissedExtras?: DismissedExtras,
      choseAgent = false
    ): Promise<boolean> => {
      if (closedRef.current) {
        return false
      }
      closedRef.current = true
      let nextState: OnboardingState
      try {
        nextState = await window.api.onboarding.update({
          flowVersion: ONBOARDING_FLOW_VERSION,
          closedAt: Date.now(),
          outcome,
          lastCompletedStep: outcome === 'completed' ? ONBOARDING_FINAL_STEP : -1,
          checklist: {
            dismissed: outcome === 'dismissed',
            ...(choseAgent ? { choseAgent: true } : {})
          }
        })
      } catch {
        // A failed write did not close onboarding; release the latch for retry.
        closedRef.current = false
        notifyProgressSaveFailure()
        return false
      }
      onOnboardingChange(nextState)
      if (outcome === 'completed' && completedPath) {
        const total = Math.max(0, Date.now() - startedAt)
        // Project selection happens later; repo_added owns is_git_repo telemetry.
        track('onboarding_completed', {
          path: completedPath,
          total_duration_ms: total
        })
      }
      if (outcome === 'dismissed') {
        trackOnboardingDismissed(lastStepReached, dismissedExtras)
      }
      return true
    },
    [onOnboardingChange, startedAt]
  )
}
