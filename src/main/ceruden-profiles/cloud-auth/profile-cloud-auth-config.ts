import {
  cleanCloudServiceUrl as cleanUrl,
  cleanCloudServiceOrigin as cleanOrigin
} from '../../../shared/network/cloud-service-url'
import { resolvePushGatewayOrigin } from '../../runtime/push/push-gateway-origin'
import { getAppEnvironment, hasAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { isDeviceManaged } from '../managed-policy/managed-policy-state'

export type CerudenCloudAuthConfig = {
  apiBaseUrl: string
  authorizeEndpoint: string
  sessionEndpoint: string
  refreshEndpoint: string
  capabilitiesEndpoint: string
  profileEndpoint: string
  orgEndpoint: string
  logoutEndpoint: string
  relayTokenEndpoint: string
  connectorTokenEndpoint: string
  relayDirectorUrl: string
  clientId: string
  scope: string
}

const DEFAULT_SCOPE = 'openid profile email offline_access'
const DEFAULT_CLIENT_ID = 'ceruden-desktop'

// Packaged main omits NODE_ENV; use packaged status to gate development auth overrides.
// No installed environment (a bare Node import) reads as unpackaged, as Electron's absent `app` did.
export function isPackagedCerudenBuild(): boolean {
  return hasAppEnvironment() && getAppEnvironment().isPackaged()
}

function endpoint(baseUrl: string, path: string): string {
  return new URL(path, `${baseUrl}/`).toString()
}

function pickEnv(primary: string | undefined, fallback: string | undefined): string | undefined {
  return primary?.trim() || fallback?.trim() || undefined
}

export function getCerudenCloudAuthConfig(
  env: NodeJS.ProcessEnv = process.env,
  packaged: boolean = isPackagedCerudenBuild(),
  managed: boolean = isDeviceManaged()
):
  | { configured: true; config: CerudenCloudAuthConfig }
  | { configured: false; setupMessage: string } {
  // Packaged managed builds ignore local env overrides so untrusted env vars cannot spoof cloud auth.
  const effectiveEnv: NodeJS.ProcessEnv = packaged && managed ? {} : env
  // Plain HTTP token endpoints are development-only.
  const allowLoopbackHttp = !packaged
  const cleanEndpointUrl = (value: string | undefined): string | null =>
    cleanUrl(value, allowLoopbackHttp)
  const configuredLoginUrl =
    effectiveEnv.CERUDEN_CLOUD_LOGIN_URL?.trim() || effectiveEnv.PERIENT_CLOUD_LOGIN_URL?.trim()
  const configuredApiBaseUrl = configuredLoginUrl || effectiveEnv.CERUDEN_CLOUD_API_URL?.trim()
  const apiBaseUrl = configuredApiBaseUrl ? cleanEndpointUrl(configuredApiBaseUrl) : null
  const clientId =
    pickEnv(effectiveEnv.CERUDEN_CLOUD_CLIENT_ID, effectiveEnv.PERIENT_CLOUD_CLIENT_ID) ||
    (packaged || configuredLoginUrl ? DEFAULT_CLIENT_ID : undefined)
  if (!apiBaseUrl || !clientId) {
    return {
      configured: false,
      setupMessage: 'Ceruden Cloud sign-in is not configured for this build.'
    }
  }

  const authBaseUrl =
    cleanEndpointUrl(
      pickEnv(effectiveEnv.CERUDEN_CLOUD_AUTH_URL, effectiveEnv.PERIENT_CLOUD_AUTH_URL)
    ) ?? apiBaseUrl
  const relayOriginInput = pickEnv(
    effectiveEnv.CERUDEN_RELAY_URL,
    effectiveEnv.PERIENT_CLOUD_RELAY_URL
  )
  return {
    configured: true,
    config: {
      apiBaseUrl,
      authorizeEndpoint:
        cleanEndpointUrl(
          pickEnv(
            effectiveEnv.CERUDEN_CLOUD_AUTHORIZE_URL,
            effectiveEnv.PERIENT_CLOUD_AUTHORIZE_URL
          )
        ) ?? endpoint(authBaseUrl, '/v1/desktop/auth/authorize'),
      sessionEndpoint:
        cleanEndpointUrl(
          pickEnv(effectiveEnv.CERUDEN_CLOUD_SESSION_URL, effectiveEnv.PERIENT_CLOUD_SESSION_URL)
        ) ?? endpoint(apiBaseUrl, '/v1/desktop/auth/session'),
      refreshEndpoint:
        cleanEndpointUrl(
          pickEnv(effectiveEnv.CERUDEN_CLOUD_REFRESH_URL, effectiveEnv.PERIENT_CLOUD_REFRESH_URL)
        ) ?? endpoint(apiBaseUrl, '/v1/desktop/auth/refresh'),
      capabilitiesEndpoint:
        cleanEndpointUrl(
          pickEnv(
            effectiveEnv.CERUDEN_CLOUD_CAPABILITIES_URL,
            effectiveEnv.PERIENT_CLOUD_CAPABILITIES_URL
          )
        ) ?? endpoint(apiBaseUrl, '/v1/desktop/auth/capabilities'),
      profileEndpoint:
        cleanEndpointUrl(
          pickEnv(effectiveEnv.CERUDEN_CLOUD_PROFILE_URL, effectiveEnv.PERIENT_CLOUD_PROFILE_URL)
        ) ?? endpoint(apiBaseUrl, '/v1/desktop/auth/profile'),
      orgEndpoint:
        cleanEndpointUrl(
          pickEnv(effectiveEnv.CERUDEN_CLOUD_ORG_URL, effectiveEnv.PERIENT_CLOUD_ORG_URL)
        ) ?? endpoint(apiBaseUrl, '/v1/desktop/auth/org'),
      logoutEndpoint:
        cleanEndpointUrl(
          pickEnv(effectiveEnv.CERUDEN_CLOUD_LOGOUT_URL, effectiveEnv.PERIENT_CLOUD_LOGOUT_URL)
        ) ?? endpoint(apiBaseUrl, '/v1/desktop/auth/logout'),
      relayTokenEndpoint:
        cleanEndpointUrl(
          pickEnv(
            effectiveEnv.CERUDEN_CLOUD_RELAY_TOKEN_URL,
            effectiveEnv.PERIENT_CLOUD_RELAY_TOKEN_URL
          )
        ) ?? endpoint(apiBaseUrl, '/v1/desktop/auth/relay-token'),
      connectorTokenEndpoint:
        cleanEndpointUrl(
          pickEnv(
            effectiveEnv.CERUDEN_CLOUD_CONNECTOR_TOKEN_URL,
            effectiveEnv.PERIENT_CLOUD_CONNECTOR_TOKEN_URL
          )
        ) ?? endpoint(apiBaseUrl, '/v1/desktop/auth/connector-token'),
      relayDirectorUrl: cleanOrigin(relayOriginInput, allowLoopbackHttp) ?? '',
      clientId,
      scope:
        pickEnv(effectiveEnv.CERUDEN_CLOUD_AUTH_SCOPE, effectiveEnv.PERIENT_CLOUD_AUTH_SCOPE) ??
        DEFAULT_SCOPE
    }
  }
}

/** Built-in Ceruden account-free relay director origin; overridable via CERUDEN_RELAY_URL or disabled with `off`. */
export const DEFAULT_HOST_KEY_RELAY_URL = 'https://relay-director.ceruden.com'

export type HostKeyRelayConfig = { relayOrigin: string; authConfig: CerudenCloudAuthConfig }

function isRelayDisabledOverride(value: string | undefined): boolean {
  const normalized = value?.trim().toLowerCase()
  return (
    normalized === 'off' || normalized === 'none' || normalized === 'false' || normalized === '0'
  )
}

/**
 * Account-free relay: the host proves its own key to the relay (no sign-in). Used only when account
 * cloud auth is not configured. CERUDEN_RELAY_URL / PERIENT_RELAY_URL overrides the built-in default.
 */
export function getHostKeyRelayConfig(
  env: NodeJS.ProcessEnv = process.env,
  packaged: boolean = isPackagedCerudenBuild(),
  managed: boolean = isDeviceManaged()
): HostKeyRelayConfig | null {
  // Managed packaged builds ignore env overrides here too, as getCerudenCloudAuthConfig does.
  const effectiveEnv: NodeJS.ProcessEnv = packaged && managed ? {} : env
  const override =
    pickEnv(effectiveEnv.CERUDEN_RELAY_URL, effectiveEnv.PERIENT_RELAY_URL) ??
    effectiveEnv.PERIENT_CLOUD_RELAY_URL?.trim()
  if (isRelayDisabledOverride(override)) {
    return null
  }
  const relayOrigin = cleanOrigin(override || DEFAULT_HOST_KEY_RELAY_URL || undefined, !packaged)
  if (!relayOrigin) {
    return null
  }
  const at = (path: string): string => endpoint(relayOrigin, path)
  return {
    relayOrigin,
    authConfig: {
      apiBaseUrl: relayOrigin,
      authorizeEndpoint: at('/v1/host/challenge'),
      sessionEndpoint: at('/v1/host/session'),
      refreshEndpoint: at('/v1/host/session'),
      capabilitiesEndpoint: '',
      profileEndpoint: '',
      orgEndpoint: '',
      logoutEndpoint: '',
      relayTokenEndpoint: at('/v1/desktop/auth/relay-token'),
      connectorTokenEndpoint: '',
      relayDirectorUrl: relayOrigin,
      clientId: 'ceruden-host',
      scope: ''
    }
  }
}

/** Host-key authentication keeps phone push available without a signed-in account. */
export function getCerudenPushGatewayUrl(
  env: NodeJS.ProcessEnv = process.env,
  packaged: boolean = isPackagedCerudenBuild()
): string {
  return resolvePushGatewayOrigin(env, packaged)
}

export function allowsPlaintextCerudenCloudSession(
  env: NodeJS.ProcessEnv = process.env,
  packaged: boolean = isPackagedCerudenBuild()
): boolean {
  return (
    env.CERUDEN_CLOUD_ALLOW_PLAINTEXT_SESSION === '1' && env.NODE_ENV !== 'production' && !packaged
  )
}

export function isCerudenCloudDevAuthEnabled(
  env: NodeJS.ProcessEnv = process.env,
  packaged: boolean = isPackagedCerudenBuild()
): boolean {
  return env.CERUDEN_CLOUD_DEV_AUTH === '1' && env.NODE_ENV !== 'production' && !packaged
}
