import type { StateCreator } from 'zustand'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { hostCopyCodeText } from '@/lib/host-copy/host-copy-text'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import type {
  ConnectCurrentCerudenProfileResult,
  CreateCloudLinkedCerudenProfileResult,
  RefreshCurrentCerudenProfileAuthResult,
  SelectCerudenProfileOrgResult,
  SignOutCurrentCerudenProfileResult
} from '../../../../../shared/ceruden-profiles/ceruden-profiles'
import type { AppState } from '../../types'
import { SIGN_IN_FAILED_TOAST_ID } from './ceruden-sign-in-failed-toast-id'

function showSignInFailedToast(description: string): void {
  toast.error(
    translate('auto.store.slices.ceruden.profiles.33290e88ed', 'Failed to connect profile'),
    {
      id: SIGN_IN_FAILED_TOAST_ID,
      // Why: it lands while the person is still in the browser, so it waits for them.
      duration: Infinity,
      description
    }
  )
}

export type CerudenProfilesAuthActions = {
  createCloudLinkedCerudenProfile: (args: {
    orgId?: string
    name?: string
  }) => Promise<CreateCloudLinkedCerudenProfileResult | null>
  connectCurrentCerudenProfile: () => Promise<ConnectCurrentCerudenProfileResult | null>
  refreshCurrentCerudenProfileAuth: () => Promise<RefreshCurrentCerudenProfileAuthResult | null>
  signOutCurrentCerudenProfile: (options?: {
    suppressSuccessToast?: boolean
  }) => Promise<SignOutCurrentCerudenProfileResult | null>
  selectCerudenProfileOrg: (orgId: string) => Promise<SelectCerudenProfileOrgResult | null>
}

export const createCerudenProfilesAuthActions: StateCreator<
  AppState,
  [],
  [],
  CerudenProfilesAuthActions
> = (set, get) => {
  let nextConnectAttempt = 0
  let appliedConnectAttempt = 0

  return {
    createCloudLinkedCerudenProfile: async (args) => {
      try {
        const result = await window.api.cerudenProfiles.createCloudLinked(args)
        set({
          cerudenProfileAuthStatus: result.auth,
          ...(result.status === 'created'
            ? {
                activeCerudenProfileId: result.activeProfileId,
                cerudenProfiles: result.profiles
              }
            : {})
        })
        if (result.status === 'created') {
          toast.success(
            translate('auto.store.slices.ceruden.profiles.319d7cf39b', 'Cloud profile created')
          )
        } else if (result.status === 'reconnect-required') {
          toast.error(
            translate('auto.store.slices.ceruden.profiles.d6e764e7db', 'Reconnect this profile')
          )
        } else if (result.status === 'failed') {
          toast.error(
            translate(
              'auto.store.slices.ceruden.profiles.f0c9e11a6d',
              'Failed to create cloud profile'
            ),
            { description: result.error }
          )
          // A profile whose local setup failed is still saved, so list it.
          void get().fetchCerudenProfiles()
        }
        return result
      } catch (err) {
        console.error('Failed to create Ceruden cloud profile:', err)
        toast.error(
          translate(
            'auto.store.slices.ceruden.profiles.f0c9e11a6d',
            'Failed to create cloud profile'
          ),
          {
            description: readIpcErrorDetail(err) ?? String(err)
          }
        )
        return null
      }
    },

    connectCurrentCerudenProfile: async () => {
      const attempt = ++nextConnectAttempt
      try {
        // Pending PKCE must not block retry; newer linked waits supersede older callbacks.
        const result = await window.api.cerudenProfiles.connectCurrent()
        if (attempt < appliedConnectAttempt) {
          return result
        }
        // Why: a new failure updates the toast in place; dismissing first can swallow it mid-exit.
        // A superseded attempt's late result must not clear a newer attempt's failure.
        if (attempt === nextConnectAttempt && result.status !== 'failed') {
          toast.dismiss(SIGN_IN_FAILED_TOAST_ID)
        }
        const alreadyConnected = get().cerudenProfileAuthStatus?.state === 'connected'
        set({
          cerudenProfileAuthStatus: result.auth,
          ...(result.status === 'connected'
            ? {
                activeCerudenProfileId: result.activeProfileId,
                cerudenProfiles: result.profiles
              }
            : {})
        })
        if (result.status === 'connected') {
          appliedConnectAttempt = attempt
          if (!alreadyConnected) {
            toast.success(
              translate('auto.store.slices.ceruden.profiles.9fcb07a796', 'Profile connected')
            )
          }
        } else if (result.status === 'unconfigured') {
          toast.error(
            translate(
              'auto.store.slices.ceruden.profiles.8b8fa73174',
              'Ceruden Cloud sign-in is not configured'
            ),
            {
              description: result.auth.setupMessage
            }
          )
        } else if (result.status === 'timed-out' && !alreadyConnected) {
          toast.error(
            translate('auto.store.slices.ceruden.profiles.signInTimedOut', 'Sign-in timed out')
          )
        } else if (
          result.status === 'failed' &&
          !alreadyConnected &&
          result.auth.state !== 'connected'
        ) {
          showSignInFailedToast(
            hostCopyCodeText(result.errorCode, translate, result.errorParams) ?? result.error
          )
        }
        return result
      } catch (err) {
        console.error('Failed to connect Ceruden profile:', err)
        if (
          attempt >= appliedConnectAttempt &&
          get().cerudenProfileAuthStatus?.state !== 'connected'
        ) {
          showSignInFailedToast(readIpcErrorDetail(err) ?? String(err))
        }
        return null
      }
    },

    refreshCurrentCerudenProfileAuth: async () => {
      try {
        const result = await window.api.cerudenProfiles.refreshAuth()
        set({
          cerudenProfileAuthStatus: result.auth,
          ...(result.status === 'refreshed'
            ? {
                activeCerudenProfileId: result.activeProfileId,
                cerudenProfiles: result.profiles
              }
            : {})
        })
        if (result.status === 'reconnect-required') {
          toast.error(
            translate('auto.store.slices.ceruden.profiles.d6e764e7db', 'Reconnect this profile')
          )
        } else if (result.status === 'failed') {
          toast.error(
            translate(
              'auto.store.slices.ceruden.profiles.2f6c78a039',
              'Failed to refresh profile auth'
            ),
            { description: result.error }
          )
        }
        return result
      } catch (err) {
        console.error('Failed to refresh Ceruden profile auth:', err)
        toast.error(
          translate(
            'auto.store.slices.ceruden.profiles.2f6c78a039',
            'Failed to refresh profile auth'
          ),
          {
            description: readIpcErrorDetail(err) ?? String(err)
          }
        )
        return null
      }
    },

    signOutCurrentCerudenProfile: async (options) => {
      nextConnectAttempt += 1
      appliedConnectAttempt = nextConnectAttempt
      toast.dismiss(SIGN_IN_FAILED_TOAST_ID)
      try {
        const result = await window.api.cerudenProfiles.signOutCurrent()
        set({
          activeCerudenProfileId: result.activeProfileId,
          cerudenProfiles: result.profiles,
          cerudenProfileAuthStatus: result.auth
        })
        if (!options?.suppressSuccessToast && result.auth.state !== 'connected') {
          toast.success(
            translate('auto.store.slices.ceruden.profiles.a37b5e6d37', 'Signed out of Ceruden')
          )
        }
        return result
      } catch (err) {
        console.error('Failed to sign out of Ceruden profile:', err)
        toast.error(
          translate('auto.store.slices.ceruden.profiles.83600521e7', 'Failed to sign out'),
          {
            description: readIpcErrorDetail(err) ?? String(err)
          }
        )
        return null
      }
    },

    selectCerudenProfileOrg: async (orgId) => {
      try {
        const result = await window.api.cerudenProfiles.selectOrg({ orgId })
        set({
          cerudenProfileAuthStatus: result.auth,
          ...(result.status === 'selected'
            ? {
                activeCerudenProfileId: result.activeProfileId,
                cerudenProfiles: result.profiles
              }
            : {})
        })
        if (result.status === 'reconnect-required') {
          toast.error(
            translate('auto.store.slices.ceruden.profiles.d6e764e7db', 'Reconnect this profile')
          )
        } else if (result.status === 'failed') {
          toast.error(
            translate(
              'auto.store.slices.ceruden.profiles.76deec8f58',
              'Failed to switch organization'
            ),
            { description: result.error }
          )
        }
        return result
      } catch (err) {
        console.error('Failed to switch Ceruden profile org:', err)
        toast.error(
          translate(
            'auto.store.slices.ceruden.profiles.76deec8f58',
            'Failed to switch organization'
          ),
          {
            description: readIpcErrorDetail(err) ?? String(err)
          }
        )
        return null
      }
    }
  }
}
