import type { StateCreator } from 'zustand'
import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { readIpcErrorDetail } from '@/runtime/errors/ipc-error'
import type {
  CerudenCloudSignInProgress,
  CerudenProfileAuthStatus,
  CerudenProfileSummary,
  SwitchCerudenProfileResult,
  TransferCerudenProfileProjectArgs,
  TransferCerudenProfileProjectResult
} from '../../../../../shared/ceruden-profiles/ceruden-profiles'
import type { AppState } from '../../types'
import { deferAsyncActions } from '../../lazy-async-slice-actions'
import type { CerudenProfilesAuthActions } from './ceruden-profiles-auth-actions'

export type CerudenProfilesSlice = CerudenProfilesAuthActions & {
  cerudenProfiles: CerudenProfileSummary[]
  activeCerudenProfileId: string | null
  cerudenProfileAuthStatus: CerudenProfileAuthStatus | null
  cerudenProfileAuthStatusError: string | null
  cerudenProfileAuthStatusLoading: boolean
  cerudenProfileSignInProgress: CerudenCloudSignInProgress | null
  cerudenProfilesMultiProfileUi: boolean
  cerudenProfilesLoading: boolean
  cerudenProfileSwitching: boolean
  fetchCerudenProfiles: () => Promise<void>
  fetchCerudenProfileAuthStatus: (
    reason?: 'initial' | 'retry' | 'refresh' | 'mount'
  ) => Promise<CerudenProfileAuthStatus | null>
  createLocalCerudenProfile: (name?: string) => Promise<CerudenProfileSummary | null>
  switchCerudenProfile: (profileId: string) => Promise<SwitchCerudenProfileResult | null>
  transferCerudenProfileProject: (
    args: TransferCerudenProfileProjectArgs
  ) => Promise<TransferCerudenProfileProjectResult | null>
}

function formatAuthStatusError(err: unknown): string {
  return (
    readIpcErrorDetail(err) ??
    translate(
      'auto.store.slices.ceruden.profiles.authStatusFailed',
      'Could not verify your organization sign-in status.'
    )
  )
}

// Auth actions never reject; a chunk that fails to load settles to their failure result with feedback.
function authActionLoadFailure(error: unknown): null {
  console.error('Failed to load Ceruden profile auth actions:', error)
  toast.error(
    translate('auto.store.slices.ceruden.profiles.33290e88ed', 'Failed to connect profile'),
    {
      description: readIpcErrorDetail(error) ?? String(error)
    }
  )
  return null
}

// Main pushes session and team-policy changes as forced reads, so a surface mount just after a good read reuses it.
const MOUNT_READ_FRESH_MS = 60_000

const createAuthStatusReader: StateCreator<
  AppState,
  [],
  [],
  CerudenProfilesSlice['fetchCerudenProfileAuthStatus']
> = (set, get) => {
  let pending: Promise<CerudenProfileAuthStatus | null> | null = null
  let readAt = Number.NEGATIVE_INFINITY

  return (reason = 'refresh') => {
    const { cerudenProfileAuthStatus, cerudenProfileAuthStatusError } = get()
    if (reason === 'initial' && (cerudenProfileAuthStatus || cerudenProfileAuthStatusError)) {
      return Promise.resolve(cerudenProfileAuthStatus)
    }
    if (
      reason === 'mount' &&
      cerudenProfileAuthStatus &&
      !cerudenProfileAuthStatusError &&
      Date.now() - readAt < MOUNT_READ_FRESH_MS
    ) {
      return Promise.resolve(cerudenProfileAuthStatus)
    }
    // Gate mounts and retries share a read. An auth-change notification needs a fresh snapshot.
    if (pending && reason !== 'refresh') {
      return pending
    }
    const request = Promise.resolve()
      .then(() => window.api.cerudenProfiles.authStatus())
      .then((status) => {
        if (pending === request) {
          readAt = Date.now()
          set({ cerudenProfileAuthStatus: status, cerudenProfileAuthStatusError: null })
        }
        return status
      })
      .catch((err: unknown) => {
        if (pending === request) {
          console.error('Failed to fetch Ceruden profile auth status:', err)
          set({ cerudenProfileAuthStatusError: formatAuthStatusError(err) })
        }
        return null
      })
      .finally(() => {
        if (pending === request) {
          pending = null
          set({ cerudenProfileAuthStatusLoading: false })
        }
      })
    pending = request
    set({ cerudenProfileAuthStatusLoading: true })
    return request
  }
}

export const createCerudenProfilesSlice: StateCreator<AppState, [], [], CerudenProfilesSlice> = (
  set,
  get,
  api
) => ({
  cerudenProfiles: [],
  activeCerudenProfileId: null,
  cerudenProfileAuthStatus: null,
  cerudenProfileAuthStatusError: null,
  cerudenProfileAuthStatusLoading: false,
  cerudenProfileSignInProgress: null,
  cerudenProfilesMultiProfileUi: false,
  cerudenProfilesLoading: false,
  cerudenProfileSwitching: false,

  fetchCerudenProfiles: async () => {
    set({ cerudenProfilesLoading: true })
    try {
      const [state] = await Promise.all([
        window.api.cerudenProfiles.list(),
        get().fetchCerudenProfileAuthStatus('initial')
      ])
      set({
        activeCerudenProfileId: state.activeProfileId,
        cerudenProfiles: state.profiles,
        cerudenProfilesMultiProfileUi: state.multiProfileUi
      })
    } catch (err) {
      console.error('Failed to fetch Ceruden profiles:', err)
    } finally {
      set({ cerudenProfilesLoading: false })
    }
  },

  fetchCerudenProfileAuthStatus: createAuthStatusReader(set, get, api),

  createLocalCerudenProfile: async (name) => {
    try {
      const state = await window.api.cerudenProfiles.createLocal({ name })
      set({
        activeCerudenProfileId: state.activeProfileId,
        cerudenProfiles: state.profiles
      })
      void get().fetchCerudenProfileAuthStatus()
      return state.profile
    } catch (err) {
      console.error('Failed to create Ceruden profile:', err)
      toast.error(
        translate('auto.store.slices.ceruden.profiles.612f7f6861', 'Failed to create profile'),
        {
          description: readIpcErrorDetail(err) ?? String(err)
        }
      )
      return null
    }
  },

  // Sign-in, sign-out and org actions run on user request, so their code loads on first call.
  ...deferAsyncActions(
    () =>
      import('./ceruden-profiles-auth-actions').then((m) =>
        m.createCerudenProfilesAuthActions(set, get, api)
      ),
    [
      'createCloudLinkedCerudenProfile',
      'connectCurrentCerudenProfile',
      'refreshCurrentCerudenProfileAuth',
      'signOutCurrentCerudenProfile',
      'selectCerudenProfileOrg'
    ],
    {
      createCloudLinkedCerudenProfile: authActionLoadFailure,
      connectCurrentCerudenProfile: authActionLoadFailure,
      refreshCurrentCerudenProfileAuth: authActionLoadFailure,
      signOutCurrentCerudenProfile: authActionLoadFailure,
      selectCerudenProfileOrg: authActionLoadFailure
    }
  ),

  switchCerudenProfile: async (profileId) => {
    if (!profileId || profileId === get().activeCerudenProfileId) {
      return { status: 'already-active' }
    }
    set({ cerudenProfileSwitching: true })
    try {
      const result = await window.api.cerudenProfiles.switchProfile({ profileId })
      if (result?.status !== 'relaunching' && result?.status !== 'relaunch-failed') {
        // Only a committed switch locks the switcher; stale already-active answers must unlock it.
        set({ cerudenProfileSwitching: false })
      }
      return result
    } catch (err) {
      console.error('Failed to switch Ceruden profile:', err)
      set({ cerudenProfileSwitching: false })
      toast.error(
        translate('auto.store.slices.ceruden.profiles.7d4bc516ee', 'Failed to switch profile'),
        {
          description: readIpcErrorDetail(err) ?? String(err)
        }
      )
      return null
    }
  },

  transferCerudenProfileProject: async (args) => {
    try {
      const result = await window.api.cerudenProfiles.transferProject(args)
      if (result.status === 'duplicate-target') {
        toast.error(
          translate(
            'auto.store.slices.ceruden.profiles.f518e89aa5',
            'Project already exists in that profile'
          )
        )
      }
      if (result.status === 'transferred' && result.appExit) {
        set({ cerudenProfileSwitching: true })
      }
      return result
    } catch (err) {
      console.error('Failed to transfer Ceruden profile project:', err)
      toast.error(
        translate('auto.store.slices.ceruden.profiles.f03ae7f27b', 'Failed to transfer project'),
        {
          description: readIpcErrorDetail(err) ?? String(err)
        }
      )
      return null
    }
  }
})
