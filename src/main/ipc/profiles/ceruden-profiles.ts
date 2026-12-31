import { ipcMain } from 'electron'
import type { Store } from '../../persistence/loading-store/store'
import type {
  CerudenCloudSignInProgress,
  CerudenProfileAuthStatus,
  CerudenProfileListResult
} from '../../../shared/ceruden-profiles/ceruden-profiles'
import { getCerudenProfileListState } from '../../ceruden-profiles/profile-index-store'
import { isMultiProfileUiEnabled } from '../../ceruden-profiles/profile-ui-scope'
import type { CerudenAccountService } from '../../ceruden-profiles/ceruden-account-service'
import { onCerudenCloudSessionInvalidated } from '../../ceruden-profiles/cloud-session/profile-cloud-session-invalidation'
import {
  broadcastCerudenProfileAuthStatusChanged,
  broadcastCerudenProfileSignInProgressChanged,
  broadcastTeamPolicyChanges
} from './ceruden-profile-auth-status-broadcast'
import {
  getCerudenCloudSignInProgress,
  onCerudenCloudSignInProgressChanged
} from '../../ceruden-profiles/cloud-auth/profile-cloud-sign-in-progress'
import { registerLazyIpcHandleGroup } from '../lazy-ipc-handle-group'
import type { RegisterCerudenProfileHandlersOptions } from './ceruden-profile-action-handlers'

const CERUDEN_PROFILE_ACTION_IPC_CHANNELS = [
  'cerudenProfiles:createLocal',
  'cerudenProfiles:switch',
  'cerudenProfiles:transferProject',
  'cerudenProfiles:findProjectProfiles',
  'cerudenProfiles:connectCurrent',
  'cerudenProfiles:cancelSignIn',
  'cerudenProfiles:createCloudLinked',
  'cerudenProfiles:refreshAuth',
  'cerudenProfiles:signOutCurrent',
  'cerudenProfiles:selectOrg',
  'cerudenProfiles:openCloudConsole'
] as const

const CERUDEN_PROFILE_ACCOUNT_DELETION_IPC_CHANNELS = [
  'cerudenProfiles:accountDeletionPreview',
  'cerudenProfiles:accountDeletionStart'
] as const

export function registerCerudenProfileHandlers(
  store: Store,
  cerudenAccount: CerudenAccountService,
  options: RegisterCerudenProfileHandlersOptions = {}
): void {
  ipcMain.handle('cerudenProfiles:list', (): CerudenProfileListResult => ({
    ...getCerudenProfileListState(),
    multiProfileUi: isMultiProfileUiEnabled()
  }))

  ipcMain.handle('cerudenProfiles:authStatus', (): CerudenProfileAuthStatus =>
    cerudenAccount.getAuthStatus()
  )

  ipcMain.handle('cerudenProfiles:signInProgress', (): CerudenCloudSignInProgress | null =>
    getCerudenCloudSignInProgress()
  )

  // Push background invalidation; re-entering onAuthMutation would loop into the relay coordinator that just failed.
  onCerudenCloudSessionInvalidated(broadcastCerudenProfileAuthStatusChanged)
  broadcastTeamPolicyChanges()
  onCerudenCloudSignInProgressChanged(broadcastCerudenProfileSignInProgressChanged)

  registerLazyIpcHandleGroup(CERUDEN_PROFILE_ACTION_IPC_CHANNELS, async (ipc) => {
    const { registerCerudenProfileActionHandlers } =
      await import('./ceruden-profile-action-handlers')
    registerCerudenProfileActionHandlers(store, cerudenAccount, options, ipc)
  })

  registerLazyIpcHandleGroup(CERUDEN_PROFILE_ACCOUNT_DELETION_IPC_CHANNELS, async (ipc) => {
    const { registerCerudenProfileAccountDeletionHandlers } =
      await import('./ceruden-profile-account-deletion-handlers')
    registerCerudenProfileAccountDeletionHandlers(cerudenAccount, ipc)
  })
}
