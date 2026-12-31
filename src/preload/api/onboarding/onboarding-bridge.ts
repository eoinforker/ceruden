import { ipcRenderer } from 'electron'
import type { ChatUiLaunchTipVariant } from '../../../shared/feature-education/chat-ui-launch-tip-audience'
import type { OnboardingState } from '../../../shared/onboarding/onboarding-state-types'
import type { PreloadApi } from '../../api-types'

export const onboardingApi = {
  get: (): Promise<OnboardingState> => ipcRenderer.invoke('onboarding:get'),
  update: (
    updates: Partial<Omit<OnboardingState, 'checklist'>> & {
      checklist?: Partial<OnboardingState['checklist']>
    }
  ): Promise<OnboardingState> => ipcRenderer.invoke('onboarding:update', updates),
  getChatUiLaunchTipVariant: (): Promise<ChatUiLaunchTipVariant> =>
    ipcRenderer.invoke('onboarding:getChatUiLaunchTipVariant'),
  findProjectRoots: (folders: readonly string[]): Promise<Record<string, string>> =>
    ipcRenderer.invoke('onboarding:findProjectRoots', folders),
  findProjectTools: (folder: string): Promise<string[]> =>
    ipcRenderer.invoke('onboarding:findProjectTools', folder)
} satisfies PreloadApi['onboarding']
