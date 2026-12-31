import type { PreloadApi } from '../../../../../preload/api-types'
import {
  DEFAULT_LOCAL_CERUDEN_PROFILE_ID,
  createDefaultLocalCerudenProfile
} from '../../../../../shared/ceruden-profiles/ceruden-profiles'
import { noopUnsubscribe } from '../web-storage'

export function createWebCerudenProfilesApi(): Partial<PreloadApi> {
  const webCerudenProfileAuthStatus = () =>
    Promise.resolve({
      activeProfileId: DEFAULT_LOCAL_CERUDEN_PROFILE_ID,
      configured: false,
      state: 'unconfigured' as const,
      persistence: 'none' as const,
      setupMessage: 'Ceruden Cloud sign-in is not available in the browser fallback.'
    })
  return {
    cerudenProfiles: {
      list: () =>
        Promise.resolve({
          activeProfileId: DEFAULT_LOCAL_CERUDEN_PROFILE_ID,
          profiles: [createDefaultLocalCerudenProfile(0)],
          multiProfileUi: false
        }),
      authStatus: webCerudenProfileAuthStatus,
      onAuthStatusChanged: () => noopUnsubscribe,
      onSignInProgressChanged: () => noopUnsubscribe,
      createLocal: () =>
        Promise.resolve({
          activeProfileId: DEFAULT_LOCAL_CERUDEN_PROFILE_ID,
          profiles: [createDefaultLocalCerudenProfile(0)],
          profile: createDefaultLocalCerudenProfile(0)
        }),
      createCloudLinked: async () => ({
        status: 'unconfigured',
        auth: await webCerudenProfileAuthStatus()
      }),
      switchProfile: () => Promise.resolve({ status: 'already-active' }),
      transferProject: (args) =>
        Promise.resolve({
          status: 'duplicate-target',
          sourceProfileId: args.sourceProfileId,
          targetProfileId: args.targetProfileId,
          sourceRepoId: args.repoId,
          duplicateRepoId: args.repoId
        }),
      findProjectProfiles: async () => ({ projects: [] }),
      connectCurrent: async () => ({
        status: 'unconfigured',
        auth: await webCerudenProfileAuthStatus()
      }),
      signInProgress: async () => null,
      cancelSignIn: async () => {},
      refreshAuth: async () => ({
        status: 'unconfigured',
        auth: await webCerudenProfileAuthStatus()
      }),
      signOutCurrent: async () => ({
        status: 'signed-out',
        auth: await webCerudenProfileAuthStatus(),
        activeProfileId: DEFAULT_LOCAL_CERUDEN_PROFILE_ID,
        profiles: [createDefaultLocalCerudenProfile(0)]
      }),
      selectOrg: async () => ({
        status: 'unconfigured',
        auth: await webCerudenProfileAuthStatus()
      }),
      openCloudConsole: async () => ({ status: 'unconfigured' }),
      accountDeletionPreview: async () => ({ status: 'unconfigured' }),
      accountDeletionStart: async () => ({
        status: 'failed',
        error: '',
        errorCode: 'unconfigured'
      })
    }
  }
}
