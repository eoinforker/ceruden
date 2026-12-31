import type { CerudenCloudAuthConfig } from '../../../ceruden-profiles/cloud-auth/profile-cloud-auth-config'
import { ensureActiveCerudenProfile } from '../../../ceruden-profiles/profile-index-store'
import { readFreshCerudenCloudSession } from '../../../ceruden-profiles/cloud-session/profile-cloud-session-refresh'
import type { RelayAuthContext } from './relay-auth-identity'

export async function readRelayAuthContext(
  authConfig: CerudenCloudAuthConfig,
  userDataPath: string
): Promise<RelayAuthContext | null> {
  const active = ensureActiveCerudenProfile(userDataPath)
  if (!active.profile.cloud) {
    return null
  }
  const session = await readFreshCerudenCloudSession(authConfig, active, userDataPath)
  if (session.status !== 'found') {
    return null
  }
  // Refresh/org selection can change linkage; derive identity from post-refresh profile state.
  const refreshed = ensureActiveCerudenProfile(userDataPath)
  const cloud = refreshed.profile.cloud
  if (!cloud || refreshed.profile.id !== active.profile.id) {
    return null
  }
  return {
    identity: {
      userId: cloud.userId,
      profileId: cloud.cloudProfileId,
      organizationId: cloud.activeOrgId ?? ''
    },
    accessToken: session.session.accessToken,
    relayEntitled: session.session.capabilities.flags['relay.use'] === true
  }
}
