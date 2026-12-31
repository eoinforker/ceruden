// Exchanges a single-use team invite token for a per-member session token during WebConnect probe.
import { EXCHANGE_PAIRING_TICKET_METHOD } from '../../../../shared/remote-runtime/pairing/ticket-exchange-capability'
import type { RuntimeStatus } from '../../../../shared/remote-runtime/session-graph/runtime-session-contracts'
import type { WebRuntimeClient } from '../runtime/client/web-runtime-client'
import type { StoredWebRuntimeEnvironment } from './web-runtime-environment'
import { setWebTeamInviteSession } from './web-team-invite-session'

function randomSessionToken(): string {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/** When status.get proves a team-invite session, rotate off the invite token onto a per-member token
 *  so a single-use link is never consumed twice when WebConnect hands off to App. */
export async function finalizeWebConnectTeamInvite(
  client: WebRuntimeClient,
  environment: StoredWebRuntimeEnvironment,
  status: RuntimeStatus | null | undefined
): Promise<StoredWebRuntimeEnvironment> {
  const session = status?.teamInviteSession
  if (!session) {
    setWebTeamInviteSession(null)
    return environment
  }
  setWebTeamInviteSession(session)
  const replacementToken = randomSessionToken()
  const exchanged = await client
    .call(EXCHANGE_PAIRING_TICKET_METHOD, { deviceToken: replacementToken }, { timeoutMs: 10_000 })
    .catch(() => null)
  if (!exchanged?.ok) {
    return environment
  }
  return {
    ...environment,
    endpoints: environment.endpoints.map((entry) => ({
      ...entry,
      deviceToken: replacementToken
    }))
  }
}
