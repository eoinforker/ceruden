import './constants'
import { CERUDEN_BROWSER_PARTITION } from '../browser/browser-session-partition'
import type { ExecutionHostId } from '../execution-host/execution-host'
import type { HostCopyCode } from '../host-copy/host-copy'
import type { CerudenCloudCapabilities } from './ceruden-cloud-capabilities'
import type { CerudenManagedAuthGateState } from './ceruden-managed-policy'

export const CERUDEN_PROFILE_INDEX_SCHEMA_VERSION = 1
export const DEFAULT_LOCAL_CERUDEN_PROFILE_ID = 'local-default'
export const DEFAULT_LOCAL_CERUDEN_PROFILE_NAME = 'Personal'
export {
  CERUDEN_PROFILE_AUTH_STATUS_CHANGED_CHANNEL,
  CERUDEN_PROFILE_SIGN_IN_PROGRESS_CHANGED_CHANNEL
} from './ceruden-profile-channels'
const LEGACY_CERUDEN_BROWSER_SESSION_PARTITION_PREFIX = 'persist:ceruden-browser-session-'

export type CerudenProfileAvatar = {
  kind: 'initials'
  initials: string
  color: 'neutral'
}

export type CerudenProfileKind = 'local' | 'cloud-linked'

export type CerudenProfileCloudSummary = {
  cloudProfileId: string
  userId: string
  email: string
  displayName?: string
  activeOrgId?: string
  activeOrgName?: string
  linkedAt: number
  lastAgentCliLock?: {
    profileId: string
    userId: string
    cloudProfileId: string
    mode: 'not_governed' | 'member' | 'off' | 'remind' | 'auto' | 'unknown'
  }
  /** Persisted when a revoked/rejected session is cleared; cleared on sign-in or explicit sign-out. */
  unexpectedSignoutEventId?: string
}

export type CerudenCloudOrgSummary = {
  orgId: string
  name: string
  role?: string
}

export type { CerudenCloudCapabilities } from './ceruden-cloud-capabilities'

export type CerudenCloudSessionPersistence = 'none' | 'encrypted' | 'memory-only' | 'dev-plaintext'

export type CerudenProfileAuthState = 'local' | 'unconfigured' | 'connected' | 'reconnect-required'

export type CerudenProfileAuthStatus = {
  activeProfileId: string
  configured: boolean
  /** Configured Ceruden Cloud sign-in origin (e.g. production or staging), when cloud auth is configured. */
  signInOrigin?: string
  state: CerudenProfileAuthState
  persistence: CerudenCloudSessionPersistence
  cloud?: CerudenProfileCloudSummary
  organizations?: CerudenCloudOrgSummary[]
  capabilities?: CerudenCloudCapabilities
  managedGate?: CerudenManagedAuthGateState
  credentialError?: string
  setupMessage?: string
  /** The account-free relay is configured: phones can pair over Relay without signing in. */
  relayWithoutSignIn?: boolean
}

export type CerudenProfileSummary = {
  id: string
  name: string
  avatar: CerudenProfileAvatar
  kind: CerudenProfileKind
  createdAt: number
  updatedAt: number
  lastOpenedAt: number
  cloud?: CerudenProfileCloudSummary
}

export type CerudenProfileIndex = {
  schemaVersion: number
  activeProfileId: string
  profiles: CerudenProfileSummary[]
}

export type CerudenProfileListState = {
  activeProfileId: string
  profiles: CerudenProfileSummary[]
}

export type CerudenProfileListResult = CerudenProfileListState & {
  // Gate the multi-profile switcher; default builds use one-profile account menus.
  multiProfileUi: boolean
}

export type CreateLocalCerudenProfileArgs = {
  name?: string
}

export type CreateLocalCerudenProfileResult = CerudenProfileListState & {
  profile: CerudenProfileSummary
}

export type CreateCloudLinkedCerudenProfileArgs = {
  orgId?: string
  name?: string
}

export type SwitchCerudenProfileArgs = {
  profileId: string
}

/** A committed switch or move always quits; relaunch-failed means the user must reopen Ceruden. */
export type CerudenProfileAppExit = 'relaunching' | 'relaunch-failed'

export type SwitchCerudenProfileResult = {
  status: 'already-active' | CerudenProfileAppExit
}

export type TransferCerudenProfileProjectMode = 'move' | 'copy'

export type TransferCerudenProfileProjectArgs = {
  sourceProfileId: string
  targetProfileId: string
  repoId: string
  mode: TransferCerudenProfileProjectMode
}

export type FindCerudenProfileProjectsByPathArgs = {
  path: string
  connectionId?: string | null
  executionHostId?: ExecutionHostId | null
  excludeProfileId?: string | null
}

export type CerudenProfileProjectPresence = {
  profileId: string
  profileName: string
  profileKind: CerudenProfileKind
  repoId: string
  repoName: string
}

export type FindCerudenProfileProjectsByPathResult = {
  projects: CerudenProfileProjectPresence[]
}

export type TransferCerudenProfileProjectResult =
  | {
      status: 'transferred'
      mode: TransferCerudenProfileProjectMode
      sourceProfileId: string
      targetProfileId: string
      sourceRepoId: string
      targetRepoId: string
      targetProjectId: string | null
      appExit?: CerudenProfileAppExit
    }
  | {
      status: 'duplicate-target'
      sourceProfileId: string
      targetProfileId: string
      sourceRepoId: string
      duplicateRepoId: string
    }

/** A sign-in in flight; `link` is set only while the browser has not answered yet. */
export type CerudenCloudSignInProgress = { link: string | null }

export type ConnectCurrentCerudenProfileResult =
  | {
      status: 'connected'
      auth: CerudenProfileAuthStatus
      activeProfileId: string
      profiles: CerudenProfileSummary[]
    }
  | {
      status: 'unconfigured'
      auth: CerudenProfileAuthStatus
    }
  | {
      status: 'cancelled'
      auth: CerudenProfileAuthStatus
    }
  | {
      status: 'timed-out'
      auth: CerudenProfileAuthStatus
    }
  | {
      status: 'failed'
      auth: CerudenProfileAuthStatus
      error: string
      /** A HOST_COPY code for `error`, so a client can show it in its own language. */
      errorCode?: HostCopyCode
      errorParams?: Record<string, string>
    }

export type CreateCloudLinkedCerudenProfileResult =
  | {
      status: 'created'
      auth: CerudenProfileAuthStatus
      activeProfileId: string
      profiles: CerudenProfileSummary[]
      profile: CerudenProfileSummary
    }
  | {
      status: 'unconfigured' | 'reconnect-required'
      auth: CerudenProfileAuthStatus
    }
  | {
      status: 'failed'
      auth: CerudenProfileAuthStatus
      error: string
    }

export type SignOutCurrentCerudenProfileResult = {
  status: 'signed-out'
  auth: CerudenProfileAuthStatus
  activeProfileId: string
  profiles: CerudenProfileSummary[]
}

export type SelectCerudenProfileOrgArgs = {
  orgId: string
}

export type SelectCerudenProfileOrgResult =
  | {
      status: 'selected'
      auth: CerudenProfileAuthStatus
      activeProfileId: string
      profiles: CerudenProfileSummary[]
    }
  | {
      status: 'unconfigured' | 'reconnect-required'
      auth: CerudenProfileAuthStatus
    }
  | {
      status: 'failed'
      auth: CerudenProfileAuthStatus
      error: string
    }

export type RefreshCurrentCerudenProfileAuthResult =
  | {
      status: 'refreshed'
      auth: CerudenProfileAuthStatus
      activeProfileId: string
      profiles: CerudenProfileSummary[]
    }
  | {
      status: 'local' | 'unconfigured' | 'reconnect-required'
      auth: CerudenProfileAuthStatus
    }
  | {
      status: 'failed'
      auth: CerudenProfileAuthStatus
      error: string
    }

export function createDefaultLocalCerudenProfile(now: number): CerudenProfileSummary {
  return {
    id: DEFAULT_LOCAL_CERUDEN_PROFILE_ID,
    name: DEFAULT_LOCAL_CERUDEN_PROFILE_NAME,
    avatar: { kind: 'initials', initials: 'P', color: 'neutral' },
    kind: 'local',
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now
  }
}

function profilePartitionHash(value: string): string {
  let hash = 2166136261
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

export function getCerudenProfileBrowserPartitionSegment(profileId: string): string {
  const safe = profileId.replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 48) || 'profile'
  return `${safe}-${profilePartitionHash(profileId)}`
}

export function getCerudenProfileBrowserDefaultPartition(profileId: string): string {
  if (profileId === DEFAULT_LOCAL_CERUDEN_PROFILE_ID) {
    return CERUDEN_BROWSER_PARTITION
  }
  return `persist:ceruden-profile-${getCerudenProfileBrowserPartitionSegment(profileId)}-browser-default`
}

export function getCerudenProfileBrowserSessionPartition(
  profileId: string,
  browserSessionProfileId: string
): string {
  if (profileId === DEFAULT_LOCAL_CERUDEN_PROFILE_ID) {
    return `${LEGACY_CERUDEN_BROWSER_SESSION_PARTITION_PREFIX}${browserSessionProfileId}`
  }
  return `persist:ceruden-profile-${getCerudenProfileBrowserPartitionSegment(
    profileId
  )}-browser-session-${browserSessionProfileId}`
}
