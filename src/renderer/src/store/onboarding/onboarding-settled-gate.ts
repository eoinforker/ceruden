import type { AppState } from '../types'

/** Later nudges (offers, star asks, intros) wait until main marks onboarding settled at launch. */
export function selectOnboardingSettled(
  s: Pick<AppState, 'persistedUIReady' | 'onboardingSettled'>
): boolean {
  return s.persistedUIReady && s.onboardingSettled
}

/** Onboarding, a tour, or a modal already owns attention, so proactive nudges must wait. */
export function selectProactiveSurfaceBusy(
  s: Pick<AppState, 'activeContextualTourId' | 'activeModal' | 'contextualToursOnboardingVisible'>
): boolean {
  return (
    s.contextualToursOnboardingVisible ||
    s.activeContextualTourId !== null ||
    s.activeModal !== 'none'
  )
}

/** One-time education that isn't a tour; whichever shows first is the only one this app session. */
export type OneTimeTip = 'feature-tip' | 'worktree-cards' | 'sidebar-sections' | 'claude-theme'

export function selectOtherOneTimeTipShown(
  s: Pick<AppState, 'oneTimeTipThisSession' | 'contextualToursStartedThisSession'>,
  tip: OneTimeTip
): boolean {
  return (
    (s.oneTimeTipThisSession !== null && s.oneTimeTipThisSession !== tip) ||
    s.contextualToursStartedThisSession.length > 0
  )
}
