import { afterEach, describe, expect, it } from 'vitest'
import { installFakeAppEnvironment } from '../../../../config/scripts/test-runtime/environment/vitest-host-ports-setup'
import { hasAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import {
  allowsPlaintextCerudenCloudSession,
  DEFAULT_HOST_KEY_RELAY_URL,
  getCerudenCloudAuthConfig,
  getCerudenPushGatewayUrl,
  getHostKeyRelayConfig,
  isCerudenCloudDevAuthEnabled
} from './profile-cloud-auth-config'

const DEV_OVERRIDES = {
  CERUDEN_CLOUD_API_URL: 'http://127.0.0.1:8787',
  CERUDEN_CLOUD_CLIENT_ID: 'local-client',
  CERUDEN_CLOUD_DEV_AUTH: '1',
  CERUDEN_CLOUD_ALLOW_PLAINTEXT_SESSION: '1'
}

describe('Ceruden cloud auth config read from the installed app environment', () => {
  afterEach(() => installFakeAppEnvironment())

  it('refuses dev auth, plaintext sessions, HTTP endpoints, and defaults to unconfigured in a packaged host', () => {
    installFakeAppEnvironment({ isPackaged: () => true })

    expect(isCerudenCloudDevAuthEnabled(DEV_OVERRIDES)).toBe(false)
    expect(allowsPlaintextCerudenCloudSession(DEV_OVERRIDES)).toBe(false)
    expect(getCerudenCloudAuthConfig(DEV_OVERRIDES)).toEqual({
      configured: false,
      setupMessage: 'Ceruden Cloud sign-in is not configured for this build.'
    })
    expect(getCerudenPushGatewayUrl({ CERUDEN_PUSH_GATEWAY_URL: 'http://127.0.0.1:9000' })).toBe('')
    expect(getCerudenPushGatewayUrl({})).toBe('')
    expect(getCerudenCloudAuthConfig({})).toEqual({
      configured: false,
      setupMessage: 'Ceruden Cloud sign-in is not configured for this build.'
    })
    expect(
      getCerudenCloudAuthConfig({
        PERIENT_CLOUD_LOGIN_URL: 'https://login.ceruden.example',
        PERIENT_CLOUD_RELAY_URL: 'https://relay.ceruden.example'
      })
    ).toMatchObject({
      configured: true,
      config: {
        apiBaseUrl: 'https://login.ceruden.example',
        relayDirectorUrl: 'https://relay.ceruden.example',
        clientId: 'ceruden-desktop'
      }
    })
    expect(
      getCerudenPushGatewayUrl({ PERIENT_PUSH_GATEWAY_URL: 'https://push.ceruden.example' })
    ).toBe('https://push.ceruden.example')
  })

  it('allows the dev overrides in an unpackaged host', () => {
    installFakeAppEnvironment({ isPackaged: () => false })

    expect(isCerudenCloudDevAuthEnabled(DEV_OVERRIDES)).toBe(true)
    expect(allowsPlaintextCerudenCloudSession(DEV_OVERRIDES)).toBe(true)
    expect(getCerudenCloudAuthConfig(DEV_OVERRIDES)).toMatchObject({
      configured: true,
      config: {
        apiBaseUrl: 'http://127.0.0.1:8787',
        relayDirectorUrl: '',
        clientId: 'local-client'
      }
    })
    expect(getCerudenCloudAuthConfig({})).toMatchObject({ configured: false })
  })

  it('ignores PERIENT_CLOUD_* and CERUDEN_CLOUD_* env overrides in a packaged managed host', () => {
    installFakeAppEnvironment({ isPackaged: () => true })

    expect(
      getCerudenCloudAuthConfig(
        {
          PERIENT_CLOUD_LOGIN_URL: 'https://spoofed.example.com',
          CERUDEN_CLOUD_API_URL: 'https://spoofed.example.com',
          CERUDEN_CLOUD_CLIENT_ID: 'spoofed-client'
        },
        true,
        true
      )
    ).toEqual({
      configured: false,
      setupMessage: 'Ceruden Cloud sign-in is not configured for this build.'
    })
  })

  it('reads as unpackaged when no app environment is installed, as a bare Node import did', () => {
    // Test setup installs a fake environment, and there is no uninstall API.
    Reflect.deleteProperty(globalThis, Symbol.for('ceruden.host.appEnvironment'))
    expect(hasAppEnvironment()).toBe(false)

    expect(isCerudenCloudDevAuthEnabled(DEV_OVERRIDES)).toBe(true)
    expect(getCerudenCloudAuthConfig({})).toMatchObject({ configured: false })
  })

  it('defaults account-free host-key relay to ceruden.com, supports self-hosted overrides and opt-out, and blocks overrides on managed hosts', () => {
    installFakeAppEnvironment({ isPackaged: () => true })

    expect(getHostKeyRelayConfig({}, true)).toMatchObject({
      relayOrigin: DEFAULT_HOST_KEY_RELAY_URL,
      authConfig: {
        relayDirectorUrl: DEFAULT_HOST_KEY_RELAY_URL,
        relayTokenEndpoint: `${DEFAULT_HOST_KEY_RELAY_URL}/v1/desktop/auth/relay-token`,
        clientId: 'ceruden-host'
      }
    })

    expect(
      getHostKeyRelayConfig({ CERUDEN_RELAY_URL: 'https://relay.selfhost.example' }, true)
    ).toMatchObject({
      relayOrigin: 'https://relay.selfhost.example',
      authConfig: {
        relayDirectorUrl: 'https://relay.selfhost.example',
        relayTokenEndpoint: 'https://relay.selfhost.example/v1/desktop/auth/relay-token'
      }
    })

    expect(getHostKeyRelayConfig({ CERUDEN_RELAY_URL: 'off' }, true)).toBeNull()
    expect(getHostKeyRelayConfig({ CERUDEN_RELAY_URL: 'http://127.0.0.1:8787' }, true)).toBeNull()
    expect(
      getHostKeyRelayConfig({ CERUDEN_RELAY_URL: 'http://127.0.0.1:8787' }, false)
    ).toMatchObject({ relayOrigin: 'http://127.0.0.1:8787' })

    // Packaged managed devices ignore untrusted local env overrides and stay on the built-in origin.
    expect(
      getHostKeyRelayConfig({ CERUDEN_RELAY_URL: 'https://spoofed.example.com' }, true, true)
    ).toMatchObject({ relayOrigin: DEFAULT_HOST_KEY_RELAY_URL })
  })
})
