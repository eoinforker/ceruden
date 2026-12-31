import type { RefreshCurrentCerudenProfileAuthResult } from '../../../shared/ceruden-profiles/ceruden-profiles'
import {
  getCerudenCloudAuthConfig,
  isCerudenCloudDevAuthEnabled
} from './profile-cloud-auth-config'
import { getCerudenProfileAuthStatusFromProfile } from './profile-cloud-auth-status'
import {
  refreshCerudenCloudCapabilities,
  uploadDesktopReportAfterCapabilityRefresh
} from './profile-cloud-client'
import { ensureActiveCerudenProfile } from '../profile-index-store'
import { refreshDevCerudenCloudProfile } from './profile-cloud-dev-service'
import {
  commitCloudSessionCapabilities,
  takeCloudSessionTicket,
  type CloudSessionTicket
} from '../cloud-session/profile-cloud-session-owner'
import { runWithFreshCerudenCloudSession } from '../cloud-session/profile-cloud-session-refresh'

export async function refreshCurrentCerudenProfileAuth(
  userDataPath: string
): Promise<RefreshCurrentCerudenProfileAuthResult> {
  const active = ensureActiveCerudenProfile(userDataPath)
  const auth = () =>
    getCerudenProfileAuthStatusFromProfile(ensureActiveCerudenProfile(userDataPath), userDataPath)
  if (!active.profile.cloud) {
    return { status: 'local', auth: auth() }
  }
  if (isCerudenCloudDevAuthEnabled()) {
    const result = refreshDevCerudenCloudProfile(active, userDataPath)
    if (result.status !== 'updated') {
      return { status: 'reconnect-required', auth: auth() }
    }
    return {
      status: 'refreshed',
      auth: auth(),
      activeProfileId: result.list.activeProfileId,
      profiles: result.list.profiles
    }
  }
  const configState = getCerudenCloudAuthConfig()
  if (!configState.configured) {
    return { status: 'unconfigured', auth: auth() }
  }
  try {
    const cloud = active.profile.cloud
    let ticket: CloudSessionTicket | undefined
    const operation = await runWithFreshCerudenCloudSession(
      configState.config,
      active,
      userDataPath,
      async (session) => {
        if (
          session.identity &&
          (session.identity.userId !== cloud.userId ||
            session.identity.cloudProfileId !== cloud.cloudProfileId)
        ) {
          throw new Error('ceruden_cloud_identity_changed_during_capability_refresh')
        }
        // Take the ticket after refresh because refreshing may relink the session.
        ticket = takeCloudSessionTicket(active.profile.id, userDataPath)
        return {
          session,
          refresh: await refreshCerudenCloudCapabilities(configState.config, session)
        }
      }
    )
    if (operation.status !== 'ok' || !ticket) {
      return { status: 'reconnect-required', auth: auth() }
    }
    const { refresh, session } = operation.value
    if (
      refresh.cloud &&
      (refresh.cloud.userId !== cloud.userId ||
        refresh.cloud.cloudProfileId !== cloud.cloudProfileId)
    ) {
      throw new Error('ceruden_cloud_identity_changed_during_capability_refresh')
    }
    const list = commitCloudSessionCapabilities(active.profile.id, userDataPath, ticket, refresh)
    if (!list) {
      return { status: 'reconnect-required', auth: auth() }
    }
    if (list.activeProfileId === active.profile.id) {
      // Reporting is separate so inventory outages do not affect sign-in or policy refresh.
      void uploadDesktopReportAfterCapabilityRefresh(
        configState.config,
        session,
        refresh.capabilities
      ).catch(() => undefined)
    }
    return {
      status: 'refreshed',
      auth: auth(),
      activeProfileId: list.activeProfileId,
      profiles: list.profiles
    }
  } catch (error) {
    return {
      status: 'failed',
      auth: auth(),
      error: error instanceof Error ? error.message : String(error)
    }
  }
}
