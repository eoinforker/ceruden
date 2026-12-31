import { ipcRenderer } from 'electron'
import { subscribeToIpc } from '../subscribe-to-ipc'
import type { PreloadApi } from '../../api-types'
import {
  CERUDEN_PROFILE_AUTH_STATUS_CHANGED_CHANNEL,
  CERUDEN_PROFILE_SIGN_IN_PROGRESS_CHANGED_CHANNEL
} from '../../../shared/ceruden-profiles/ceruden-profile-channels'
import type {
  CerudenCloudSignInProgress,
  CerudenProfileListResult,
  SwitchCerudenProfileResult,
  TransferCerudenProfileProjectResult
} from '../../../shared/ceruden-profiles/ceruden-profiles'
import { prepareAndInvokeAppRestart } from '../../renderer/restart/renderer-restart-wiring'
import { awaitBeforeUnloadCheckpoint } from '../../renderer/renderer-runtime'

export const cerudenProfilesApi = {
  initialManagedDevice: process.argv.includes('--ceruden-managed-device'),
  list: () => ipcRenderer.invoke('cerudenProfiles:list'),
  authStatus: () => ipcRenderer.invoke('cerudenProfiles:authStatus'),
  onAuthStatusChanged: (callback: () => void): (() => void) => {
    const listener = (): void => callback()
    return subscribeToIpc(CERUDEN_PROFILE_AUTH_STATUS_CHANGED_CHANNEL, listener)
  },
  onSignInProgressChanged: (
    callback: (progress: CerudenCloudSignInProgress | null) => void
  ): (() => void) => {
    const listener = (_event: unknown, progress: CerudenCloudSignInProgress | null): void =>
      callback(progress)
    return subscribeToIpc(CERUDEN_PROFILE_SIGN_IN_PROGRESS_CHANGED_CHANNEL, listener)
  },
  createLocal: (args) => ipcRenderer.invoke('cerudenProfiles:createLocal', args),
  createCloudLinked: (args) => ipcRenderer.invoke('cerudenProfiles:createCloudLinked', args),
  switchProfile: (args) =>
    prepareAndInvokeAppRestart(
      window,
      (): Promise<SwitchCerudenProfileResult> => ipcRenderer.invoke('cerudenProfiles:switch', args),
      awaitBeforeUnloadCheckpoint,
      (result) => result.status !== 'already-active'
    ),
  transferProject: async (args) => {
    const invoke = (): Promise<TransferCerudenProfileProjectResult> =>
      ipcRenderer.invoke('cerudenProfiles:transferProject', args)
    if (args.mode !== 'move') {
      return invoke()
    }
    const current: CerudenProfileListResult = await ipcRenderer.invoke('cerudenProfiles:list')
    if (args.sourceProfileId !== current.activeProfileId) {
      return invoke()
    }
    return prepareAndInvokeAppRestart(
      window,
      invoke,
      awaitBeforeUnloadCheckpoint,
      (result) => result.status === 'transferred' && result.appExit !== undefined
    )
  },
  findProjectProfiles: (args) => ipcRenderer.invoke('cerudenProfiles:findProjectProfiles', args),
  connectCurrent: () => ipcRenderer.invoke('cerudenProfiles:connectCurrent'),
  signInProgress: () => ipcRenderer.invoke('cerudenProfiles:signInProgress'),
  cancelSignIn: () => ipcRenderer.invoke('cerudenProfiles:cancelSignIn'),
  refreshAuth: () => ipcRenderer.invoke('cerudenProfiles:refreshAuth'),
  signOutCurrent: () => ipcRenderer.invoke('cerudenProfiles:signOutCurrent'),
  selectOrg: (args) => ipcRenderer.invoke('cerudenProfiles:selectOrg', args),
  openCloudConsole: (args) => ipcRenderer.invoke('cerudenProfiles:openCloudConsole', args),
  accountDeletionPreview: () => ipcRenderer.invoke('cerudenProfiles:accountDeletionPreview'),
  accountDeletionStart: (args) => ipcRenderer.invoke('cerudenProfiles:accountDeletionStart', args)
} satisfies PreloadApi['cerudenProfiles']
