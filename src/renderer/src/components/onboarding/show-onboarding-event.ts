import type { OnboardingState } from '../../../../shared/onboarding/onboarding-state-types'

const ONBOARDING_REOPENED_EVENT = 'ceruden:onboarding-reopened'

// Tracks an explicit Help > Setup Wizard reopen so OnboardingFlow renders the full wizard instead of auto-skipping.
let manualReopenActive = false

export function isOnboardingManuallyReopened(): boolean {
  return manualReopenActive
}

export function clearOnboardingManualReopen(): void {
  manualReopenActive = false
}

export function isFreshFirstRunOnboarding(onboarding: OnboardingState): boolean {
  if (manualReopenActive) {
    return false
  }
  const { checklist } = onboarding
  return (
    onboarding.lastCompletedStep < 0 &&
    !checklist.choseAgent &&
    !checklist.ranFirstAgent &&
    !checklist.addedRepo &&
    !checklist.addedFolder
  )
}

export async function showOnboardingFromRenderer(): Promise<void> {
  manualReopenActive = true
  const nextOnboarding = await window.api.onboarding.update({
    closedAt: null,
    outcome: null,
    lastCompletedStep: -1,
    // Manual reopening clears dismissal while preserving activation history.
    checklist: { dismissed: false }
  })
  window.dispatchEvent(
    new CustomEvent<OnboardingState>(ONBOARDING_REOPENED_EVENT, { detail: nextOnboarding })
  )
}

export function onOnboardingReopened(callback: (state: OnboardingState) => void): () => void {
  const listener = (event: Event): void => {
    callback((event as CustomEvent<OnboardingState>).detail)
  }
  window.addEventListener(ONBOARDING_REOPENED_EVENT, listener)
  return () => window.removeEventListener(ONBOARDING_REOPENED_EVENT, listener)
}
