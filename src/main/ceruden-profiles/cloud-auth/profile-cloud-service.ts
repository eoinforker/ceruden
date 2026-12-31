import type {
  ConnectCurrentCerudenProfileResult,
  CreateCloudLinkedCerudenProfileArgs,
  CreateCloudLinkedCerudenProfileResult,
  CerudenProfileAuthStatus,
  SelectCerudenProfileOrgResult,
  SignOutCurrentCerudenProfileResult
} from '../../../shared/ceruden-profiles/ceruden-profiles'
import { ensureActiveCerudenProfile } from '../profile-index-store'
import {
  getCerudenCloudAuthConfig,
  isCerudenCloudDevAuthEnabled
} from './profile-cloud-auth-config'
import {
  invalidateCloudSessionChanges,
  readCloudSession,
  signInCloudSession,
  signOutCloudSession
} from '../cloud-session/profile-cloud-session-owner'
import {
  createCerudenCloudProfile,
  exchangeCerudenCloudAuthCode,
  revokeCerudenCloudSession
} from './profile-cloud-client'
import { cloudSignInFailure } from './profile-cloud-request-error'
import { beginCerudenCloudPkceFlow, type CerudenCloudBrowserReturn } from './profile-cloud-pkce'
import { cerudenCloudCallbackOutcomeOf } from './profile-cloud-callback-page'
import {
  createCloudLinkedCerudenProfileRecord,
  unlinkCerudenProfileFromCloud
} from './profile-cloud-index'
import { runWithFreshCerudenCloudSession } from '../cloud-session/profile-cloud-session-refresh'
import {
  connectDevCerudenCloudProfile,
  createDevCloudLinkedCerudenProfile,
  selectDevCerudenCloudOrg
} from './profile-cloud-dev-service'
import { getCerudenProfileAuthStatusFromProfile } from './profile-cloud-auth-status'
import { selectCloudOrg } from '../cloud-org/profile-cloud-org-selection'
import {
  endCerudenCloudSignInProgress,
  setCerudenCloudSignInLink,
  startCerudenCloudSignInProgress
} from './profile-cloud-sign-in-progress'
import { clearRelayRegionPreferenceCache } from '../../runtime/mobile-cloud-relay/region-selection/relay-region-preference'

import './profile-cloud-capability-refresh'
import {
  commitExchangedCloudSession,
  type CloudSessionCommitGuards
} from '../cloud-session/profile-cloud-session-commit'
import * as connectAttempts from './profile-cloud-connect-attempts'
import { loadOrCreateHostInstallationId } from '../../runtime/hosts/platform-probe/host-descriptor'

function invalidateOutstandingCloudConnectAttempts(): number {
  const epoch = connectAttempts.supersedeCloudConnectAttempts()
  endCerudenCloudSignInProgress()
  return epoch
}

export function getCurrentCerudenProfileAuthStatus(userDataPath: string): CerudenProfileAuthStatus {
  return getCerudenProfileAuthStatusFromProfile(
    ensureActiveCerudenProfile(userDataPath),
    userDataPath
  )
}

export async function connectCurrentCerudenProfile(
  userDataPath: string,
  openBrowser: (url: string) => Promise<void>,
  mayCommit?: CloudSessionCommitGuards['mayCommit']
): Promise<ConnectCurrentCerudenProfileResult> {
  const active = ensureActiveCerudenProfile(userDataPath)
  if (isCerudenCloudDevAuthEnabled()) {
    const list = connectDevCerudenCloudProfile(active, userDataPath)
    return {
      status: 'connected',
      auth: getCurrentCerudenProfileAuthStatus(userDataPath),
      activeProfileId: list.activeProfileId,
      profiles: list.profiles
    }
  }

  const configState = getCerudenCloudAuthConfig()
  if (!configState.configured) {
    return {
      status: 'unconfigured',
      auth: getCerudenProfileAuthStatusFromProfile(active, userDataPath)
    }
  }

  const attempt = connectAttempts.beginCloudConnectAttempt()
  const browserWait = new AbortController()
  startCerudenCloudSignInProgress(attempt, () => browserWait.abort())
  let respondToBrowser: CerudenCloudBrowserReturn['respond'] | undefined
  const finish = (
    result: ConnectCurrentCerudenProfileResult
  ): ConnectCurrentCerudenProfileResult => {
    respondToBrowser?.(cerudenCloudCallbackOutcomeOf(result))
    return result
  }
  try {
    const code = await beginCerudenCloudPkceFlow(configState.config, active.profile.id, {
      openBrowser,
      signal: browserWait.signal,
      onAuthorizeUrl: (link) => setCerudenCloudSignInLink(attempt, link)
    })
    respondToBrowser = code.respond
    // The browser came back, so its link is spent.
    setCerudenCloudSignInLink(attempt, null)
    if (connectAttempts.isCloudConnectAttemptSuperseded(attempt)) {
      return finish({ status: 'cancelled', auth: getCurrentCerudenProfileAuthStatus(userDataPath) })
    }
    const exchange = await exchangeCerudenCloudAuthCode(configState.config, {
      ...code,
      localProfileId: active.profile.id,
      // Created if missing: a first sign-in may come before anything else wrote it.
      machineId: await loadOrCreateHostInstallationId(userDataPath).catch(() => null)
    })
    const outcome = await commitExchangedCloudSession({
      config: configState.config,
      profileId: active.profile.id,
      userDataPath,
      attempt,
      exchange,
      guards: { mayCommit }
    })
    if (outcome.status === 'cancelled') {
      return finish({ status: 'cancelled', auth: getCurrentCerudenProfileAuthStatus(userDataPath) })
    }
    if (outcome.status === 'refused') {
      // The refusal's English, and its code when it has one.
      return finish({
        ...outcome,
        status: 'failed',
        auth: getCurrentCerudenProfileAuthStatus(userDataPath)
      })
    }
    return finish({
      status: 'connected',
      auth: getCurrentCerudenProfileAuthStatus(userDataPath),
      activeProfileId: outcome.list.activeProfileId,
      profiles: outcome.list.profiles
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (
      message === 'ceruden_cloud_auth_timeout' &&
      connectAttempts.isNewestCloudConnectAttempt(attempt)
    ) {
      return finish({ status: 'timed-out', auth: getCurrentCerudenProfileAuthStatus(userDataPath) })
    }
    if (
      message === 'ceruden_cloud_auth_timeout' ||
      message === 'ceruden_cloud_auth_denied' ||
      message === 'ceruden_cloud_auth_cancelled'
    ) {
      return finish({ status: 'cancelled', auth: getCurrentCerudenProfileAuthStatus(userDataPath) })
    }
    return finish({
      status: 'failed',
      auth: getCurrentCerudenProfileAuthStatus(userDataPath),
      ...cloudSignInFailure(error, message)
    })
  } finally {
    endCerudenCloudSignInProgress(attempt)
  }
}

export async function signOutCurrentCerudenProfile(
  userDataPath: string
): Promise<SignOutCurrentCerudenProfileResult> {
  // Pending browser sign-ins must not relink after explicit sign-out.
  const signOutEpoch = invalidateOutstandingCloudConnectAttempts()
  const active = ensureActiveCerudenProfile(userDataPath)
  const configState = getCerudenCloudAuthConfig()
  const session = readCloudSession(active.profile.id, userDataPath)
  // Fence before network I/O so in-flight refreshes cannot save after sign-out.
  invalidateCloudSessionChanges(active.profile.id, userDataPath)
  if (!isCerudenCloudDevAuthEnabled() && configState.configured && session.status === 'found') {
    await revokeCerudenCloudSession(configState.config, session.session).catch(() => undefined)
  }
  if (connectAttempts.cloudConnectLinkEpoch() > signOutEpoch) {
    const current = ensureActiveCerudenProfile(userDataPath)
    return {
      status: 'signed-out',
      auth: getCurrentCerudenProfileAuthStatus(userDataPath),
      activeProfileId: current.index.activeProfileId,
      profiles: current.index.profiles
    }
  }
  signOutCloudSession(active.profile.id, userDataPath)
  const list = unlinkCerudenProfileFromCloud(active.profile.id, userDataPath)
  try {
    clearRelayRegionPreferenceCache(userDataPath)
  } catch {
    // A leftover latency cache must not fail the sign-out itself.
  }
  return {
    status: 'signed-out',
    auth: getCurrentCerudenProfileAuthStatus(userDataPath),
    activeProfileId: list.activeProfileId,
    profiles: list.profiles
  }
}

export async function createCloudLinkedCerudenProfile(
  userDataPath: string,
  args: CreateCloudLinkedCerudenProfileArgs,
  initialize?: (profileId: string) => void | Promise<void>
): Promise<CreateCloudLinkedCerudenProfileResult> {
  const active = ensureActiveCerudenProfile(userDataPath)
  const currentAuth = () => getCurrentCerudenProfileAuthStatus(userDataPath)
  try {
    if (isCerudenCloudDevAuthEnabled()) {
      const result = await createDevCloudLinkedCerudenProfile(
        active,
        userDataPath,
        args,
        initialize
      )
      if (result.status !== 'created') {
        return {
          status: 'reconnect-required',
          auth: getCerudenProfileAuthStatusFromProfile(active, userDataPath)
        }
      }
      return {
        status: 'created',
        auth: currentAuth(),
        ...result.list
      }
    }

    const configState = getCerudenCloudAuthConfig()
    if (!configState.configured) {
      return {
        status: 'unconfigured',
        auth: getCerudenProfileAuthStatusFromProfile(active, userDataPath)
      }
    }

    const operation = await runWithFreshCerudenCloudSession(
      configState.config,
      active,
      userDataPath,
      (session) => createCerudenCloudProfile(configState.config, session, args)
    )
    if (operation.status !== 'ok') {
      return { status: 'reconnect-required', auth: currentAuth() }
    }
    const created = operation.value
    const list = await createCloudLinkedCerudenProfileRecord(
      created.cloud,
      { name: args.name, capabilities: created.capabilities },
      userDataPath,
      (profileId) => signInCloudSession(profileId, userDataPath, created),
      initialize
    )
    return {
      status: 'created',
      auth: currentAuth(),
      ...list
    }
  } catch (error) {
    return {
      status: 'failed',
      auth: currentAuth(),
      error: error instanceof Error ? error.message : String(error)
    }
  }
}

export async function selectCurrentCerudenProfileOrg(
  userDataPath: string,
  orgId: string
): Promise<SelectCerudenProfileOrgResult> {
  const active = ensureActiveCerudenProfile(userDataPath)
  const currentAuth = () => getCurrentCerudenProfileAuthStatus(userDataPath)
  if (isCerudenCloudDevAuthEnabled()) {
    const result = selectDevCerudenCloudOrg(active, userDataPath, orgId)
    if (result.status !== 'updated') {
      return {
        status: 'reconnect-required',
        auth: getCerudenProfileAuthStatusFromProfile(active, userDataPath)
      }
    }
    return {
      status: 'selected',
      auth: currentAuth(),
      activeProfileId: result.list.activeProfileId,
      profiles: result.list.profiles
    }
  }

  const configState = getCerudenCloudAuthConfig()
  if (!configState.configured) {
    return {
      status: 'unconfigured',
      auth: getCerudenProfileAuthStatusFromProfile(active, userDataPath)
    }
  }
  try {
    const list = await selectCloudOrg({
      config: configState.config,
      active,
      userDataPath,
      orgId
    })
    if (!list) {
      return { status: 'reconnect-required', auth: currentAuth() }
    }
    return {
      status: 'selected',
      auth: currentAuth(),
      activeProfileId: list.activeProfileId,
      profiles: list.profiles
    }
  } catch (error) {
    return {
      status: 'failed',
      auth: currentAuth(),
      error: error instanceof Error ? error.message : String(error)
    }
  }
}
