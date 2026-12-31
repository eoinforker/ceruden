import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { installFakeAppEnvironment } from '../../../../config/scripts/test-runtime/environment/vitest-host-ports-setup'
import {
  EVAL_SHARE_URL,
  resolveEvalShareUrl
} from '../../../cli/bot-automation-eval/bot-automation-eval-artifacts'
import {
  CERUDEN_DOCS_URL,
  FEATURE_WALL_WORKFLOWS
} from '../../../shared/feature-education/explore/feature-wall-workflows'
import {
  GOOGLE_PERSONAL_APP_LINKS,
  resolveGooglePersonalAppLinks
} from '../../../shared/google/google-console-setup'
import { isCerudenCloudSignInPage } from '../../../shared/ceruden-account-server-sign-in'
import { buildAwsOidcCliSetupScript } from '../../../shared/project/cloud/aws-secrets-permissions-policy'
import {
  buildAwsOidcTrustPolicyJson,
  buildProjectOidcClaims,
  CERUDEN_CLOUD_OIDC_ISSUER,
  resolveProjectCloudOidcIssuer
} from '../../../shared/project/cloud/project-cloud-oidc-contract'
import {
  botShareIdFromArguments,
  parseBotShareId,
  parseSkillShareId,
  resolveConfiguredShareHosts,
  skillShareIdFromArguments
} from '../../../shared/skills/sharing/skill-share-link'
import {
  ARTIFACT_CLOUD_UNCONFIGURED_ERROR,
  resolveArtifactCloudApiUrl
} from '../../artifacts/artifact-cloud-config'
import {
  DEFAULT_CONNECTOR_ORIGIN,
  resolveConnectorOrigin
} from '../../connector-cloud/connector-origin'
import {
  fetchPluginInstallStats,
  PLUGIN_INSTALL_STATS_URL,
  PluginInstallStatsService,
  resolvePluginInstallStatsUrl
} from '../../plugins/catalog/plugin-install-stats-service'
import {
  fetchPluginKillList,
  PLUGIN_KILL_LIST_URL,
  PluginKillListService,
  resolvePluginKillListUrl
} from '../../plugins/catalog/plugin-kill-list-service'
import { DesktopPushService } from '../../runtime/push/desktop-push-service'
import { resolvePushGatewayOrigin } from '../../runtime/push/push-gateway-origin'
import { getCerudenCloudAuthConfig, getCerudenPushGatewayUrl } from './profile-cloud-auth-config'

const UPSTREAM_HOST_RE = /(?:^|[^a-z0-9-])(?:onceruden\.dev|ceruden\.dev)(?:$|[^a-z0-9-])/i
const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ceruden-cloud-decouple-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  installFakeAppEnvironment()
  vi.unstubAllEnvs()
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true })
  }
})

describe('Ceruden cloud endpoint decoupling with default (unset) env', () => {
  it('keeps cloud auth, relay, push gateway, and connector origins unconfigured unless explicitly overridden', () => {
    installFakeAppEnvironment({ isPackaged: () => true })

    expect(getCerudenCloudAuthConfig({}, true)).toMatchObject({ configured: false })
    expect(getCerudenCloudAuthConfig({}, false)).toMatchObject({ configured: false })
    expect(resolvePushGatewayOrigin({}, true)).toBe('')
    expect(resolvePushGatewayOrigin({}, false)).toBe('')
    expect(getCerudenPushGatewayUrl({}, true)).toBe('')
    expect(DEFAULT_CONNECTOR_ORIGIN).toBe('')
    expect(resolveConnectorOrigin({}, true)).toBe('')
    expect(resolveConnectorOrigin({}, false)).toBe('')

    const configuredAuth = getCerudenCloudAuthConfig(
      {
        PERIENT_CLOUD_LOGIN_URL: 'https://login.selfhost.example',
        PERIENT_CLOUD_RELAY_URL: 'https://relay.selfhost.example'
      },
      true
    )
    expect(configuredAuth).toMatchObject({
      configured: true,
      config: {
        apiBaseUrl: 'https://login.selfhost.example',
        relayDirectorUrl: 'https://relay.selfhost.example'
      }
    })
    expect(
      resolvePushGatewayOrigin({ PERIENT_PUSH_GATEWAY_URL: 'https://push.selfhost.example' }, true)
    ).toBe('https://push.selfhost.example')
    expect(
      resolvePushGatewayOrigin({ CERUDEN_PUSH_GATEWAY_URL: 'https://push.legacy.example' }, true)
    ).toBe('https://push.legacy.example')
    expect(
      resolveConnectorOrigin({ PERIENT_CONNECTOR_URL: 'https://connector.selfhost.example' }, true)
    ).toBe('https://connector.selfhost.example')
    expect(
      resolveConnectorOrigin({ CERUDEN_CONNECTOR_URL: 'https://connector.legacy.example' }, true)
    ).toBe('https://connector.legacy.example')
  })

  it('returns null from DesktopPushService.create when gatewayUrl is empty', () => {
    const created = DesktopPushService.create({
      runtime: {} as never,
      runtimeRpc: {
        getE2EEKeypair: () => ({ publicKey: new Uint8Array(32), secretKey: new Uint8Array(64) }),
        getDeviceRegistry: () => ({})
      } as never,
      gatewayUrl: ''
    })
    expect(created).toBeNull()
  })

  it('fails closed for artifact cloud API when unset and supports self-hosted HTTPS origins', () => {
    expect(() => resolveArtifactCloudApiUrl(undefined, {}, true)).toThrow(
      ARTIFACT_CLOUD_UNCONFIGURED_ERROR
    )
    expect(() => resolveArtifactCloudApiUrl(undefined, {}, false)).toThrow(
      ARTIFACT_CLOUD_UNCONFIGURED_ERROR
    )
    expect(
      resolveArtifactCloudApiUrl(
        undefined,
        { PERIENT_ARTIFACTS_API_URL: 'https://share.selfhost.example' },
        true
      )
    ).toBe('https://share.selfhost.example')
    expect(
      resolveArtifactCloudApiUrl(
        undefined,
        { CERUDEN_ARTIFACTS_API_URL: 'https://share.legacy.example' },
        true
      )
    ).toBe('https://share.legacy.example')

    expect(EVAL_SHARE_URL).not.toMatch(UPSTREAM_HOST_RE)
    expect(resolveEvalShareUrl({})).toBe('https://share.ceruden.invalid/a/eval-report')
    expect(
      resolveEvalShareUrl({ PERIENT_EVAL_SHARE_URL: 'https://share.selfhost.example/a/custom' })
    ).toBe('https://share.selfhost.example/a/custom')
  })

  it('skips network fetches and returns empty plugin stats and kill-list when unset', async () => {
    const fetchSpy = vi.fn(async () => {
      throw new Error('network fetch must not be called when unconfigured')
    })

    expect(PLUGIN_INSTALL_STATS_URL).toBe('')
    expect(resolvePluginInstallStatsUrl({}, true)).toBe('')
    expect(
      resolvePluginInstallStatsUrl(
        { PERIENT_PLUGIN_STATS_URL: 'https://plugins.selfhost.example/stats.json' },
        true
      )
    ).toBe('https://plugins.selfhost.example/stats.json')
    await expect(fetchPluginInstallStats(fetchSpy, '')).resolves.toEqual({
      generatedAt: null,
      installs: {}
    })

    expect(PLUGIN_KILL_LIST_URL).toBe('')
    expect(resolvePluginKillListUrl({}, true)).toBe('')
    expect(
      resolvePluginKillListUrl(
        { PERIENT_PLUGIN_KILL_LIST_URL: 'https://plugins.selfhost.example/kill-list.json' },
        true
      )
    ).toBe('https://plugins.selfhost.example/kill-list.json')
    await expect(fetchPluginKillList(fetchSpy, '')).resolves.toEqual({
      version: 1,
      generatedAt: '1970-01-01T00:00:00Z',
      plugins: []
    })

    vi.stubEnv('PERIENT_PLUGIN_STATS_URL', '')
    vi.stubEnv('CERUDEN_PLUGIN_STATS_URL', '')
    vi.stubEnv('PERIENT_PLUGIN_KILL_LIST_URL', '')
    vi.stubEnv('CERUDEN_PLUGIN_KILL_LIST_URL', '')

    const dataDir = makeTempDir()
    const statsService = new PluginInstallStatsService({
      pluginsDataDir: dataDir,
      isFetchAllowed: () => true
    })
    await expect(statsService.getInstallCounts()).resolves.toEqual({})
    await statsService.settled()

    const killListService = new PluginKillListService({ pluginsDataDir: dataDir })
    await expect(killListService.refresh()).resolves.toEqual({
      version: 1,
      generatedAt: '1970-01-01T00:00:00Z',
      plugins: []
    })
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('decouples OIDC, sign-in origin checks, skill/bot share hosts, Google branding, and feature docs links', () => {
    vi.stubEnv('EXPO_PUBLIC_CERUDEN_CLOUD_LOGIN_URL', '')
    vi.stubEnv('EXPO_PUBLIC_PERIENT_CLOUD_LOGIN_URL', '')
    vi.stubEnv('CERUDEN_CLOUD_LOGIN_URL', '')
    vi.stubEnv('PERIENT_CLOUD_LOGIN_URL', '')
    vi.stubEnv('CERUDEN_CLOUD_API_URL', '')
    vi.stubEnv('CERUDEN_SHARE_HOSTS', '')
    vi.stubEnv('PERIENT_SHARE_HOSTS', '')
    vi.stubEnv('EXPO_PUBLIC_CERUDEN_SHARE_URL', '')
    vi.stubEnv('EXPO_PUBLIC_PERIENT_SHARE_URL', '')
    vi.stubEnv('PERIENT_ARTIFACTS_API_URL', '')
    vi.stubEnv('CERUDEN_ARTIFACTS_API_URL', '')
    vi.stubEnv('PERIENT_CLOUD_OIDC_ISSUER', '')
    vi.stubEnv('CERUDEN_CLOUD_OIDC_ISSUER', '')

    expect(CERUDEN_CLOUD_OIDC_ISSUER).toBe('')
    expect(resolveProjectCloudOidcIssuer({})).toBe('')
    expect(
      buildProjectOidcClaims({
        orgId: 'org-1',
        projectId: 'proj-1',
        principalKind: 'bot',
        principalId: 'bot-1'
      }).iss
    ).toBe('')
    expect(buildAwsOidcTrustPolicyJson({ projectId: 'proj-1' })).not.toMatch(UPSTREAM_HOST_RE)
    expect(buildAwsOidcCliSetupScript({ projectId: 'proj-1' })).not.toMatch(UPSTREAM_HOST_RE)

    expect(isCerudenCloudSignInPage('https://login.ceruden.com/approve')).toBe(false)
    expect(
      isCerudenCloudSignInPage(
        'https://login.selfhost.example/approve',
        'https://login.selfhost.example'
      )
    ).toBe(true)

    expect(resolveConfiguredShareHosts({}).size).toBe(0)
    expect(parseSkillShareId('https://app.ceruden.com/skills/share/abc123')).toBeNull()
    expect(parseSkillShareId('https://share.ceruden.com/skills/share/abc123')).toBeNull()
    expect(parseBotShareId('https://share.ceruden.com/bots/share/bot123')).toBeNull()
    expect(parseSkillShareId('perient://skills/share/abc123')).toBe('abc123')
    expect(parseBotShareId('ceruden://bots/share/bot123')).toBe('bot123')
    expect(skillShareIdFromArguments(['perient://skills/share/abc123'])).toBe('abc123')
    expect(botShareIdFromArguments(['perient://bots/share/bot123'])).toBe('bot123')
    const customHosts = resolveConfiguredShareHosts({
      PERIENT_ARTIFACTS_API_URL: 'https://share.selfhost.example'
    })
    expect(
      parseSkillShareId('https://share.selfhost.example/skills/share/abc123', customHosts)
    ).toBe('abc123')

    expect(GOOGLE_PERSONAL_APP_LINKS.homePage).not.toMatch(UPSTREAM_HOST_RE)
    expect(GOOGLE_PERSONAL_APP_LINKS.privacyPolicy).not.toMatch(UPSTREAM_HOST_RE)
    expect(GOOGLE_PERSONAL_APP_LINKS.authorizedDomain).not.toMatch(UPSTREAM_HOST_RE)
    expect(
      resolveGooglePersonalAppLinks({
        PERIENT_GOOGLE_APP_HOME_URL: 'https://ceruden.selfhost.example'
      })
    ).toEqual({
      homePage: 'https://ceruden.selfhost.example',
      privacyPolicy: 'https://ceruden.selfhost.example/privacy',
      authorizedDomain: 'ceruden.selfhost.example'
    })

    for (const workflow of FEATURE_WALL_WORKFLOWS) {
      expect(workflow.docsUrl.startsWith(CERUDEN_DOCS_URL)).toBe(true)
      expect(workflow.docsUrl).not.toMatch(UPSTREAM_HOST_RE)
    }
  })

  it.each([
    ['PERIENT_', {}],
    ['CERUDEN_', { PERIENT_: 'https://stale.example' }]
  ] as const)('reads %s settings, current names first', (prefix, stale) => {
    const settings = (name: string, value: string): Record<string, string> => ({
      ...('PERIENT_' in stale ? { [`PERIENT_${name}`]: stale.PERIENT_ } : {}),
      [`${prefix}${name}`]: value
    })
    const origin = 'https://self.example'
    expect(getCerudenCloudAuthConfig(settings('CLOUD_LOGIN_URL', origin), true)).toMatchObject({
      configured: true,
      config: { apiBaseUrl: origin }
    })
    expect(resolvePushGatewayOrigin(settings('PUSH_GATEWAY_URL', origin), true)).toBe(origin)
    expect(resolveConnectorOrigin(settings('CONNECTOR_URL', origin), true)).toBe(origin)
    expect(resolveArtifactCloudApiUrl(undefined, settings('ARTIFACTS_API_URL', origin), true)).toBe(
      origin
    )
    expect(resolveEvalShareUrl(settings('EVAL_SHARE_URL', `${origin}/a`))).toBe(`${origin}/a`)
    expect(resolvePluginInstallStatsUrl(settings('PLUGIN_STATS_URL', `${origin}/s`), true)).toBe(
      `${origin}/s`
    )
    expect(resolvePluginKillListUrl(settings('PLUGIN_KILL_LIST_URL', `${origin}/k`), true)).toBe(
      `${origin}/k`
    )
    expect(resolveProjectCloudOidcIssuer(settings('CLOUD_OIDC_ISSUER', origin))).toBe(origin)
    expect([...resolveConfiguredShareHosts(settings('SHARE_HOSTS', 'self.example'))]).toEqual([
      'self.example'
    ])
    expect(resolveGooglePersonalAppLinks(settings('GOOGLE_APP_HOME_URL', origin)).homePage).toBe(
      resolveGooglePersonalAppLinks({ CERUDEN_GOOGLE_APP_HOME_URL: origin }).homePage
    )
  })
})
