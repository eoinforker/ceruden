import { mainSessionFetch } from '../network/main-session-fetch'
import type { CerudenCloudAuthConfig } from './cloud-auth/profile-cloud-auth-config'

const PROBE_TIMEOUT_MS = 10_000

/** Whether Ceruden Cloud accepts server sign-ins; checked before any browser opens because a
 * browser-side `unauthorized_client` never reaches the host. */
export type CerudenServerSignInProbe = (
  config: Pick<CerudenCloudAuthConfig, 'apiBaseUrl'>,
  clientId: string
) => Promise<boolean>

export async function probeCerudenServerSignIn(
  config: Pick<CerudenCloudAuthConfig, 'apiBaseUrl'>,
  clientId: string
): Promise<boolean> {
  const url = new URL(
    `/v1/desktop/auth/clients/${encodeURIComponent(clientId)}`,
    `${config.apiBaseUrl}/`
  )
  let response: Response
  try {
    response = await mainSessionFetch(url, { signal: AbortSignal.timeout(PROBE_TIMEOUT_MS) })
  } catch {
    throw new Error("Couldn't reach Ceruden Cloud. Check this server's network and try again.")
  }
  await response.body?.cancel().catch(() => {})
  if (response.status === 200) {
    return true
  }
  if (response.status === 404) {
    return false
  }
  throw new Error(`Ceruden Cloud answered ${response.status}. Try again in a moment.`)
}
