import { agentCliPolicy } from '../../shared/updater/agent-cli-update-mode'
import type {
  AccountDeletionPreviewResult,
  AccountDeletionStartResult
} from '../../shared/ceruden-profiles/account-deletion'
import type {
  ConnectCurrentCerudenProfileResult,
  CreateCloudLinkedCerudenProfileArgs,
  CreateCloudLinkedCerudenProfileResult,
  CerudenProfileAuthStatus,
  RefreshCurrentCerudenProfileAuthResult,
  SelectCerudenProfileOrgResult,
  SignOutCurrentCerudenProfileResult
} from '../../shared/ceruden-profiles/ceruden-profiles'
import { getProfileUserDataPath } from './profile-storage-paths'
import {
  connectCurrentCerudenProfile,
  createCloudLinkedCerudenProfile,
  getCurrentCerudenProfileAuthStatus,
  selectCurrentCerudenProfileOrg,
  signOutCurrentCerudenProfile
} from './cloud-auth/profile-cloud-service'
import {
  previewCurrentCerudenAccountDeletion,
  startCurrentCerudenAccountDeletion
} from './cloud-auth/account-deletion-service'
import { refreshCurrentCerudenProfileAuth } from './cloud-auth/profile-cloud-capability-refresh'
import { openCerudenCloudConsole } from './cloud-console/cloud-console-link'
import type {
  CerudenCloudConsoleOpenResult,
  CerudenCloudConsoleSection
} from '../../shared/ceruden-cloud-console'
import type { CerudenCloudAuthConfig } from './cloud-auth/profile-cloud-auth-config'
import { signInCurrentCerudenProfileWithCode } from './cloud-auth/profile-cloud-code-sign-in'
import type { CerudenCloudAuthorizationCode } from './cloud-auth/profile-cloud-pkce'
import type {
  CloudAccountTransition,
  CloudSessionCommitGuards
} from './cloud-session/profile-cloud-session-commit'

/** Side effects every account change must run, whichever caller (window or runtime RPC) made it. */
export type CerudenAccountLifecycleHooks = {
  /** After a sign-in, org change or capability refresh succeeds. */
  onAuthMutation?: () => void
  /** After `onAuthMutation`, for a completed sign-in only (never a refresh), even as the same account. */
  onSignedIn?: () => void
  /** Before sign-out touches the network, so nothing keeps running as the old account. */
  onBeforeSignOut?: () => void
  onAfterSignOut?: () => void
}

export type CerudenAccountServicePorts = {
  /** Hosts without a browser (cerudend) never start the loopback flow, so they pass a refusing opener. */
  openBrowser: (url: string) => Promise<void>
  userDataPath?: () => string
  hooks?: CerudenAccountLifecycleHooks
  /** Links other features made under an account; while they exist, only that account may be
   * signed in (D5). */
  accountBoundLinks?: AccountBoundLinks
}

export type AccountBoundLinks = {
  /** The profile whose links these are; an account change for any other profile is refused. */
  profileId: () => string | null
  /** Why `nextUserId` may not become the account, or null. A link with no recorded owner belongs
   * to `profileUserId`, the profile's current account. */
  refusal: (nextUserId: string, profileUserId: string | null) => string | null
  /** The accounts the links belong to and the bots that hold them, for a page that warns before a move. */
  holders?: (profileUserId: string | null) => { ownerUserIds: string[]; botNames: string[] }
}

/** One Ceruden account per host; Electron-free so desktop and cerudend share it. */
export class CerudenAccountService {
  private readonly openBrowser: (url: string) => Promise<void>
  private readonly userDataPath: () => string
  private readonly hooks: CerudenAccountLifecycleHooks
  private readonly accountBoundLinks: AccountBoundLinks | undefined
  private readonly signOutListeners = new Set<() => void>()

  constructor(ports: CerudenAccountServicePorts) {
    this.openBrowser = ports.openBrowser
    this.userDataPath = ports.userDataPath ?? getProfileUserDataPath
    this.hooks = ports.hooks ?? {}
    this.accountBoundLinks = ports.accountBoundLinks
  }

  /** Checked against the exchanged identity right before an account is committed. */
  private readonly mayCommit = (transition: CloudAccountTransition): string | null => {
    const links = this.accountBoundLinks
    if (!links) {
      return null
    }
    if (links.profileId() !== transition.profileId) {
      return 'The Ceruden profile changed during sign-in. Try again.'
    }
    return links.refusal(transition.nextUserId, transition.currentUserId)
  }

  getAuthStatus(): CerudenProfileAuthStatus {
    return getCurrentCerudenProfileAuthStatus(this.userDataPath())
  }

  /** What a sign-in's approval page shows before it moves this host to another account: the
   *  account it was on, and who its bots' links belong to. */
  signInContext(): {
    previous: { userId: string; email: string } | null
    links: { ownerUserIds: string[]; botNames: string[] } | null
  } {
    const cloud = this.getAuthStatus().cloud
    const previous = cloud ? { userId: cloud.userId, email: cloud.email } : null
    const links = this.accountBoundLinks?.holders?.(previous?.userId ?? null) ?? null
    return { previous, links: links && links.ownerUserIds.length > 0 ? links : null }
  }

  async connect(): Promise<ConnectCurrentCerudenProfileResult> {
    const result = await connectCurrentCerudenProfile(
      this.userDataPath(),
      this.openBrowser,
      this.mayCommit
    )
    if (result.status === 'connected') {
      this.hooks.onAuthMutation?.()
      this.hooks.onSignedIn?.()
    } else if (result.status === 'failed') {
      console.warn('[ceruden-account] Sign-in failed:', result.error)
    }
    return result
  }

  /** Finishes a sign-in whose browser leg ran on another device. */
  async signInWithCode(
    config: CerudenCloudAuthConfig,
    code: CerudenCloudAuthorizationCode,
    guards: Pick<
      CloudSessionCommitGuards,
      'signal' | 'requireSealedStorage' | 'expectedLinkEpoch'
    > = {}
  ): Promise<ConnectCurrentCerudenProfileResult> {
    const result = await signInCurrentCerudenProfileWithCode(this.userDataPath(), config, code, {
      ...guards,
      mayCommit: this.mayCommit
    })
    if (result.status === 'connected') {
      this.hooks.onAuthMutation?.()
      this.hooks.onSignedIn?.()
    }
    return result
  }

  async createCloudLinked(
    args: CreateCloudLinkedCerudenProfileArgs,
    initialize?: (profileId: string) => void | Promise<void>
  ): Promise<CreateCloudLinkedCerudenProfileResult> {
    const result = await createCloudLinkedCerudenProfile(this.userDataPath(), args, initialize)
    if (result.status === 'created') {
      this.hooks.onAuthMutation?.()
    }
    return result
  }

  openConsole(section: CerudenCloudConsoleSection): Promise<CerudenCloudConsoleOpenResult> {
    return openCerudenCloudConsole(this.userDataPath(), section, this.openBrowser)
  }

  accountDeletionPreview(): Promise<AccountDeletionPreviewResult> {
    return previewCurrentCerudenAccountDeletion(this.userDataPath())
  }

  accountDeletionStart(email: string, expectedUserId: string): Promise<AccountDeletionStartResult> {
    return startCurrentCerudenAccountDeletion(this.userDataPath(), email, expectedUserId)
  }

  async refreshAuth(options?: {
    notifyUnchanged?: boolean
  }): Promise<RefreshCurrentCerudenProfileAuthResult> {
    const previous = options?.notifyUnchanged === false ? this.getAuthStatus() : undefined
    const result = await refreshCurrentCerudenProfileAuth(this.userDataPath())
    const statusChanged =
      result.status === 'refreshed' ||
      (result.status === 'reconnect-required' && previous?.state !== result.auth.state) ||
      (result.status === 'failed' &&
        previous !== undefined &&
        previous.managedGate?.blocked !== result.auth.managedGate?.blocked)
    if (statusChanged && (!previous || authPolicyChanged(previous, result.auth))) {
      this.hooks.onAuthMutation?.()
    }
    return result
  }

  async selectOrg(orgId: string): Promise<SelectCerudenProfileOrgResult> {
    const result = await selectCurrentCerudenProfileOrg(this.userDataPath(), orgId)
    if (result.status === 'selected') {
      this.hooks.onAuthMutation?.()
    }
    return result
  }

  /** Every sign-out, whichever caller (window or runtime RPC) made it. */
  onSignOutStarted(listener: () => void): () => void {
    this.signOutListeners.add(listener)
    return () => {
      this.signOutListeners.delete(listener)
    }
  }

  async signOut(): Promise<SignOutCurrentCerudenProfileResult> {
    for (const listener of this.signOutListeners) {
      listener()
    }
    this.hooks.onBeforeSignOut?.()
    return signOutCurrentCerudenProfile(this.userDataPath()).finally(this.hooks.onAfterSignOut)
  }
}

function authPolicyChanged(
  previous: CerudenProfileAuthStatus,
  next: CerudenProfileAuthStatus
): boolean {
  return (
    agentCliPolicy(previous) !== agentCliPolicy(next) ||
    previous.cloud?.activeOrgId !== next.cloud?.activeOrgId ||
    previous.state !== next.state ||
    previous.managedGate?.blocked !== next.managedGate?.blocked ||
    previous.managedGate?.reason !== next.managedGate?.reason ||
    JSON.stringify(previous.capabilities?.flags) !== JSON.stringify(next.capabilities?.flags) ||
    JSON.stringify(previous.capabilities?.teamPolicy) !==
      JSON.stringify(next.capabilities?.teamPolicy)
  )
}
