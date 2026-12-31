import type { ConnectCurrentCerudenProfileResult } from '../../../shared/ceruden-profiles/ceruden-profiles'
import type { CerudenCloudAuthConfig } from './profile-cloud-auth-config'
import { exchangeCerudenCloudAuthCode } from './profile-cloud-client'
import { cloudSignInFailure } from './profile-cloud-request-error'
import { beginCloudConnectAttempt } from './profile-cloud-connect-attempts'
import type { CerudenCloudAuthorizationCode } from './profile-cloud-pkce'
import { getCurrentCerudenProfileAuthStatus } from './profile-cloud-service'
import {
  commitExchangedCloudSession,
  type CloudSessionCommitGuards
} from '../cloud-session/profile-cloud-session-commit'
import { ensureActiveCerudenProfile } from '../profile-index-store'
import { loadOrCreateHostInstallationId } from '../../runtime/hosts/platform-probe/host-descriptor'

/** Redeems a code whose browser leg ran on another device; the verifier never left this host. */
export async function signInCurrentCerudenProfileWithCode(
  userDataPath: string,
  config: CerudenCloudAuthConfig,
  code: CerudenCloudAuthorizationCode,
  guards: CloudSessionCommitGuards = {}
): Promise<ConnectCurrentCerudenProfileResult> {
  const active = ensureActiveCerudenProfile(userDataPath)
  const attempt = beginCloudConnectAttempt()
  const auth = () => getCurrentCerudenProfileAuthStatus(userDataPath)
  let exchange: Awaited<ReturnType<typeof exchangeCerudenCloudAuthCode>>
  try {
    exchange = await exchangeCerudenCloudAuthCode(config, {
      ...code,
      localProfileId: active.profile.id,
      // Created if missing: a first sign-in may come before anything else wrote it.
      machineId: await loadOrCreateHostInstallationId(userDataPath).catch(() => null)
    })
  } catch (error) {
    return {
      status: 'failed',
      auth: auth(),
      ...cloudSignInFailure(error)
    }
  }
  const outcome = await commitExchangedCloudSession({
    config,
    profileId: active.profile.id,
    userDataPath,
    attempt,
    exchange,
    guards
  })
  if (outcome.status === 'cancelled') {
    return { status: 'cancelled', auth: auth() }
  }
  if (outcome.status === 'refused') {
    // The refusal's English, and its code when it has one.
    return { ...outcome, status: 'failed', auth: auth() }
  }
  return {
    status: 'connected',
    auth: auth(),
    activeProfileId: outcome.list.activeProfileId,
    profiles: outcome.list.profiles
  }
}
