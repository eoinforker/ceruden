import type { ChatUiLaunchTipVariant } from '../../../shared/feature-education/chat-ui-launch-tip-audience'
import type { OnboardingState } from '../../../shared/onboarding/onboarding-state-types'

export type OnboardingApi = {
  get: () => Promise<OnboardingState>
  // Main merges checklist fields individually.
  update: (
    updates: Partial<Omit<OnboardingState, 'checklist'>> & {
      checklist?: Partial<OnboardingState['checklist']>
    }
  ) => Promise<OnboardingState>
  /** Fixed from the profile saved before Chat UI left Experimental. */
  getChatUiLaunchTipVariant: () => Promise<ChatUiLaunchTipVariant>
  /** Maps each local folder inside a Git repo to that repo's main checkout. */
  findProjectRoots: (folders: readonly string[]) => Promise<Record<string, string>>
  /** Catalog ids of the hosted tools a local project already uses. */
  findProjectTools: (folder: string) => Promise<string[]>
}

/** 'waiting' leaves the one-time ask unspent until more clean runs or onboarding settles. */
export type StarNagAgentValueMomentResult =
  | { status: 'ready'; mode: 'gh' | 'web' }
  | { status: 'waiting' }
  | { status: 'busy' }
  | { status: 'skipped' }

export type StarNagApi = {
  onShow: (callback: (payload?: { mode?: 'gh' | 'web' }) => void) => () => void
  onHide: (callback: () => void) => () => void
  dismiss: () => Promise<void>
  later: () => Promise<void>
  complete: () => Promise<void>
  disable: () => Promise<void>
  openWeb: () => Promise<void>
  starCeruden: () => Promise<boolean>
  forceShow: () => Promise<void>
  onRecorderChanged: (callback: (enabled: boolean) => void) => () => void
  agentValueMoment: (count: number) => Promise<StarNagAgentValueMomentResult>
  showAgentValueMoment: () => Promise<void>
}
