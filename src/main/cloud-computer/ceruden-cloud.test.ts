import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  formatCerudenCloudAuthDeepLink,
  parseCerudenCloudAuthDeepLink
} from '../../shared/cloud-computer/ceruden-cloud-auth-link'
import { boatAccount } from './boat-account'
import { toFailure } from './boat-recipe-values'
import { CerudenCloudApiClient, parseCerudenCloudCredential } from './ceruden-cloud-api-client'
import {
  completeCerudenCloudAuthDeepLink,
  resetPendingCerudenCloudSignInsForTest,
  startCerudenCloudSignIn
} from './ceruden-cloud-auth'
import { INSTALL_LABEL, INSTANCE_LABEL } from './cloud-computer-account'
import type { CloudComputerExecClient } from './cloud-computer-exec-client'
import { readCloudComputerPreferences } from './cloud-computer-files'
import {
  collectLocalHandoffBundle,
  syncLocalConfigToCloudComputer
} from './cloud-computer-local-handoff'

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' }
  })
}

const tempDirs: string[] = []

afterEach(async () => {
  resetPendingCerudenCloudSignInsForTest()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      await rm(dir, { recursive: true, force: true })
    }
  }
})

describe('Ceruden Cloud managed turnkey provider', () => {
  it('parses valid ceruden://cloud/auth deep links and rejects spoofed or insecure overrides', () => {
    const formatted = formatCerudenCloudAuthDeepLink({
      token: 'cer_abcdef0123456789abcdef',
      state: 'nonce_1234567890abcd',
      baseUrl: 'https://cloud.ceruden.com'
    })
    expect(parseCerudenCloudAuthDeepLink(formatted)).toEqual({
      token: 'cer_abcdef0123456789abcdef',
      state: 'nonce_1234567890abcd',
      baseUrl: 'https://cloud.ceruden.com'
    })
    expect(
      parseCerudenCloudAuthDeepLink(
        'ceruden://cloud/auth?t=cer_abcdef0123456789abcdef&s=nonce_1234567890abcd&u=http://evil.example.com'
      )
    ).toBeNull()
    expect(parseCerudenCloudAuthDeepLink('ceruden://cloud/auth?t=short&s=123')).toBeNull()
    expect(parseCerudenCloudAuthDeepLink('https://cloud.ceruden.com/auth')).toBeNull()
  })

  it('completes 1-click sign-in once with CSRF state verification and rejects replays', async () => {
    const userDataDir = await mkdtemp(join(tmpdir(), 'ceruden-cloud-auth-'))
    tempDirs.push(userDataDir)

    // Ceruden Cloud isn't open yet, so a brand-new install starts where one computer is free.
    const initialPrefs = await readCloudComputerPreferences(userDataDir)
    expect(initialPrefs.provider).toBe('instabox')
    expect(initialPrefs.shareLocalConfig).toBe(true)

    const { signInUrl, state } = startCerudenCloudSignIn({
      baseUrl: 'https://cloud.ceruden.com',
      now: 1_000_000
    })
    expect(signInUrl).toContain('https://cloud.ceruden.com/auth/github')
    expect(signInUrl).toContain(`state=${state}`)

    let savedCredential = ''
    const mockFetch = async (input: string | URL): Promise<Response> => {
      const url = new URL(String(input))
      if (url.pathname === '/v1/me') {
        return jsonResponse({
          userId: 'usr_123',
          handle: 'eoinforker',
          plan: null,
          canSubscribe: true
        })
      }
      return new Response(null, { status: 404 })
    }

    const okResult = await completeCerudenCloudAuthDeepLink(
      { token: 'cer_valid_token_0123456789', state },
      {
        userDataDir,
        fetch: mockFetch,
        saveKey: async (cred) => {
          savedCredential = cred
        },
        now: 1_005_000
      }
    )
    expect(okResult).toEqual({ ok: true, handle: 'eoinforker' })
    expect(savedCredential).toBe('cer_valid_token_0123456789')

    // Replaying the same state nonce must fail.
    const replay = await completeCerudenCloudAuthDeepLink(
      { token: 'cer_valid_token_0123456789', state },
      { userDataDir, fetch: mockFetch, now: 1_006_000 }
    )
    expect(replay.ok).toBe(false)
  })

  it('reads its own account and drives its computers through Boat’s API with our session', async () => {
    const cred = parseCerudenCloudCredential('https://cloud.ceruden.com|cer_session_1234567890')
    const seen: string[] = []
    const client = new CerudenCloudApiClient(cred!, {
      fetch: async (input, init) => {
        const { pathname } = new URL(String(input))
        seen.push(`${pathname} ${new Headers(init?.headers).get('authorization')}`)
        return pathname === '/v1/me'
          ? jsonResponse({ userId: 'usr_1', handle: 'ana', plan: 'pro', usedHours: 12.5 })
          : pathname === '/v1/boat/sandboxes'
            ? jsonResponse({
                sandboxes: [
                  {
                    id: 'sb_1',
                    state: 'archived',
                    type: 'default',
                    labels: { [INSTANCE_LABEL]: 'inst-1', [INSTALL_LABEL]: 'install-a' }
                  }
                ]
              })
            : jsonResponse({ code: 'out_of_hours', message: 'No hours left.' }, 402)
      }
    })

    expect(await client.me()).toMatchObject({ plan: 'pro', usedHours: 12.5, canSubscribe: false })
    expect(await boatAccount(client.computers, 'ceruden-cloud').list()).toMatchObject([
      { provider: 'ceruden-cloud', id: 'sb_1', state: 'asleep', monthDollars: null }
    ])
    const refused = await client.computers.resume('sb_1', 600).catch(toFailure)
    // Boat's own wording would send our customers to Boat's billing page.
    expect(refused).toEqual({ error: 'Ceruden Cloud: No hours left.' })
    expect(seen).toEqual([
      '/v1/me Bearer cer_session_1234567890',
      '/v1/boat/sandboxes Bearer cer_session_1234567890',
      '/v1/boat/sandboxes/sb_1/resume Bearer cer_session_1234567890'
    ])
  })

  it('packages sanitized local MCP configs and skills without leaking OAuth tokens', async () => {
    const fakeHome = await mkdtemp(join(tmpdir(), 'ceruden-handoff-'))
    tempDirs.push(fakeHome)

    await mkdir(join(fakeHome, '.ceruden', 'skills', 'deploy'), { recursive: true })
    await writeFile(
      join(fakeHome, '.claude.json'),
      JSON.stringify({
        oauthAccount: { accessToken: 'secret-must-not-copy' },
        mcpServers: { linear: { command: 'npx', args: ['-y', '@linear/mcp'] } }
      }),
      'utf8'
    )
    await writeFile(
      join(fakeHome, '.ceruden', 'skills', 'deploy', 'SKILL.md'),
      '# Deploy skill\n',
      'utf8'
    )

    const bundle = await collectLocalHandoffBundle(fakeHome)
    expect(bundle.map((f) => f.remoteRelativePath)).toEqual([
      '.claude.json',
      '.ceruden/skills/deploy/SKILL.md'
    ])
    const claudePayload = new TextDecoder().decode(bundle[0].bytes)
    expect(claudePayload).toContain('mcpServers')
    expect(claudePayload).not.toContain('secret-must-not-copy')

    const uploadedPaths: string[] = []
    const mockExec: CloudComputerExecClient = {
      upload: async (_id, targetPath) => {
        uploadedPaths.push(targetPath)
      },
      run: async (_id, body) => ({
        exitCode: 0,
        stdout: body.command.includes('$HOME') ? '/home/dev' : '',
        stderr: '',
        timedOut: false
      })
    }
    const count = await syncLocalConfigToCloudComputer(mockExec, 'cc-1', { homeDir: fakeHome })
    expect(count).toBe(2)
    expect(uploadedPaths).toEqual([
      '/home/dev/.claude.json',
      '/home/dev/.ceruden/skills/deploy/SKILL.md'
    ])
  })

  it('rejects malformed or non-HTTP(S) control-plane URLs in manual Ceruden Cloud credentials', () => {
    expect(parseCerudenCloudCredential('https://cloud.example.com/|cer_token_123')).toEqual({
      baseUrl: 'https://cloud.example.com',
      token: 'cer_token_123'
    })
    expect(parseCerudenCloudCredential('file:///etc/passwd|cer_token_123')).toBeNull()
    expect(parseCerudenCloudCredential('not-a-url|cer_token_123')).toBeNull()
    expect(parseCerudenCloudCredential('javascript:alert(1)|cer_token_123')).toBeNull()
  })
})
