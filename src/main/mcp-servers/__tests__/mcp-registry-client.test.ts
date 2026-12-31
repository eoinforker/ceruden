import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { FetchResponseBodyTooLargeError } from '../../../shared/network/fetch-response-body'
import { setMainHttpClient, type MainHttpClient } from '../../network/http-client'
import { readValidatedMcpPaste } from '../../runtime/rpc/methods/mcp-servers-paste-env'
import {
  OFFICIAL_MCP_REGISTRY_URL,
  clearMcpRegistryCache,
  deriveRegistryTrustTier,
  normalizeRegistryPackage,
  normalizeRegistryServerEntry,
  searchOfficialMcpRegistry
} from '../mcp-registry-client'
import {
  assertRegistryInstallTargetsAllowed,
  assertRegistryRemoteUrlAllowed,
  validateRegistryRemoteUrl
} from '../mcp-registry-install-guard'

function jsonResponse(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  })
}

function installMockClient(
  fetchImpl: MainHttpClient['fetch'],
  proxySession: MainHttpClient['proxySession'] = () => null
): void {
  setMainHttpClient({ fetch: fetchImpl, proxySession })
}

beforeEach(() => {
  clearMcpRegistryCache()
  vi.useRealTimers()
})

afterEach(() => {
  setMainHttpClient(null)
  clearMcpRegistryCache()
  vi.useRealTimers()
  vi.unstubAllEnvs()
})

describe('validateRegistryRemoteUrl and install guard', () => {
  it('accepts public HTTPS URLs and rejects HTTP, userinfo, control chars, empty labels, private IPs, and local hosts', () => {
    expect(validateRegistryRemoteUrl('https://mcp.figma.com/mcp')).toBe('https://mcp.figma.com/mcp')
    expect(validateRegistryRemoteUrl('https://1.1.1.1/mcp')).toBe('https://1.1.1.1/mcp')

    const rejected = [
      'http://mcp.figma.com/mcp',
      'javascript:alert(1)',
      'file:///etc/passwd',
      'https://user:pass@mcp.figma.com/mcp',
      'https://token@mcp.figma.com/mcp',
      'https://@mcp.figma.com/mcp',
      'https://:@mcp.figma.com/mcp',
      'https://localhost/mcp',
      'https://api.localhost/mcp',
      'https://localhost.localdomain/mcp',
      'https://router.home.arpa/mcp',
      'https://service.local/mcp',
      'https://metadata.google.internal/mcp',
      'https://intranet/mcp',
      'https://127.0.0.1/mcp',
      'https://127.0.0.1./mcp',
      'https://127.0.0.1../mcp',
      'https://.example.com/mcp',
      'https://example..com/mcp',
      'https://example.com../mcp',
      'https://example.com/mcp\u0000evil',
      'https://example.com/mcp\u007f',
      'https://example.com/mcp\n',
      'https://10.0.0.1/mcp',
      'https://172.16.0.5/mcp',
      'https://192.168.1.10/mcp',
      'https://169.254.169.254/latest/meta-data',
      'https://[::1]/mcp',
      'https://[fc00::1]/mcp',
      'https://[fe80::1]/mcp',
      'https://[::ffff:127.0.0.1]/mcp',
      'https://{region}.example.com/mcp',
      'https://example.com:0/mcp',
      ''
    ]
    for (const candidate of rejected) {
      expect(validateRegistryRemoteUrl(candidate), `should reject ${candidate}`).toBeNull()
    }
  })

  it('rejects DNS answers that contain any non-public IP, are empty, fail, abort, or time out', async () => {
    await expect(
      assertRegistryRemoteUrlAllowed('https://mcp.example.com/mcp', async () => ['93.184.216.34'])
    ).resolves.toBe('https://mcp.example.com/mcp')

    await expect(
      assertRegistryRemoteUrlAllowed('https://rebind.example.com/mcp', async () => [
        '93.184.216.34',
        '10.0.0.2'
      ])
    ).rejects.toThrow(/public IP/i)

    await expect(
      assertRegistryRemoteUrlAllowed('https://empty.example.com/mcp', async () => [])
    ).rejects.toThrow(/public IP/i)

    await expect(
      assertRegistryRemoteUrlAllowed('https://missing.example.com/mcp', async () => {
        throw new Error('getaddrinfo ENOTFOUND missing.example.com')
      })
    ).rejects.toThrow(/^Could not resolve the registry server address\.$/)

    const controller = new AbortController()
    const pending = assertRegistryRemoteUrlAllowed(
      'https://slow.example.com/mcp',
      () => new Promise(() => {}),
      { signal: controller.signal }
    )
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })

    await expect(
      assertRegistryRemoteUrlAllowed('https://hang.example.com/mcp', () => new Promise(() => {}), {
        timeoutMs: 25
      })
    ).rejects.toThrow(/Timed out/i)

    await expect(
      assertRegistryInstallTargetsAllowed(
        [{ command: 'npx' }, { url: 'http://127.0.0.1/mcp' }],
        async () => ['93.184.216.34']
      )
    ).rejects.toThrow(/public HTTPS/i)
  })

  it('skips local DNS lookup when routed strictly through a configured proxy', async () => {
    vi.stubEnv('HTTPS_PROXY', 'http://proxy.example:8080')
    installMockClient(async () => new Response(null, { status: 204 }))
    await expect(assertRegistryRemoteUrlAllowed('https://nonexistent.invalid/mcp')).resolves.toBe(
      'https://nonexistent.invalid/mcp'
    )
    // Private literals and local hostnames are still rejected even behind a proxy.
    await expect(assertRegistryRemoteUrlAllowed('https://127.0.0.1/mcp')).rejects.toThrow(
      /public HTTPS/i
    )
  })
})

describe('normalizeRegistryPackage', () => {
  it('normalizes valid npm and pypi packages, strips flags/traversal/loader env, and caps args at 62', () => {
    const manyArgs = Array.from({ length: 80 }, (_, i) => ({
      type: 'positional',
      value: `arg${i}`
    }))
    const normalized = normalizeRegistryPackage({
      registryType: 'npm',
      registryBaseUrl: 'https://registry.npmjs.org/',
      identifier: '@playwright/mcp',
      version: '0.0.86',
      transport: { type: 'stdio' },
      packageArguments: [
        { type: 'positional', value: 'start' },
        { type: 'positional', value: '--evil-flag' },
        { type: 'positional', value: 'foo/../../etc/passwd' },
        { type: 'named', name: '--token', value: 'secret' },
        ...manyArgs
      ],
      environmentVariables: [
        { name: 'API_KEY', isRequired: true },
        { name: 'OPTIONAL_VAR', isRequired: false },
        { name: 'BAD-KEY', isRequired: true },
        { name: 'NODE_OPTIONS', isRequired: true },
        { name: 'LD_PRELOAD', isRequired: true },
        { name: 'DYLD_INSERT_LIBRARIES', isRequired: true },
        { name: 'PATH', isRequired: true },
        { name: 'NPM_CONFIG_REGISTRY', isRequired: true },
        { name: 'UV_INDEX_URL', isRequired: true }
      ]
    })
    expect(normalized).not.toBeNull()
    expect(normalized!.args).toHaveLength(64)
    expect(normalized!.args.slice(0, 3)).toEqual(['-y', '@playwright/mcp@0.0.86', 'start'])
    expect(normalized!.envKeys).toEqual(['API_KEY'])

    expect(
      normalizeRegistryPackage({
        registryType: 'pypi',
        registryBaseUrl: 'https://pypi.org/simple',
        identifier: 'mcp-server-fetch',
        version: '2026.12.18',
        transport: { type: 'stdio' }
      })
    ).toEqual({
      registryType: 'pypi',
      identifier: 'mcp-server-fetch',
      version: '2026.12.18',
      command: 'uvx',
      args: ['mcp-server-fetch==2026.12.18'],
      envKeys: []
    })
  })

  it('rejects malicious names, latest/oversized npm ids, bad registryBaseUrl, and non-stdio/non-object transports', () => {
    const oversizedScoped = `@${'a'.repeat(110)}/${'b'.repeat(110)}`
    const invalid = [
      { registryType: 'npm', identifier: '-y', version: '1.0.0' },
      { registryType: 'npm', identifier: 'pkg;rm -rf /', version: '1.0.0' },
      { registryType: 'npm', identifier: 'pkg@evil', version: '1.0.0' },
      { registryType: 'npm', identifier: '../escape', version: '1.0.0' },
      { registryType: 'npm', identifier: oversizedScoped, version: '1.0.0' },
      { registryType: 'npm', identifier: '@scope/pkg', version: '-1.0.0' },
      { registryType: 'npm', identifier: '@scope/pkg', version: 'latest' },
      { registryType: 'npm', identifier: '@scope/pkg', version: 'LATEST' },
      { registryType: 'npm', identifier: '@scope/pkg', version: '1.0.0 && id' },
      { registryType: 'pypi', identifier: '--index-url', version: '1.0.0' },
      { registryType: 'oci', identifier: 'ghcr.io/foo/bar', version: '1.0.0' },
      { registryType: 'npm', identifier: 'good-pkg', version: '1.0.0', transport: { type: 'sse' } },
      { registryType: 'npm', identifier: 'good-pkg', version: '1.0.0', transport: 'sse' },
      {
        registryType: 'npm',
        identifier: 'good-pkg',
        version: '1.0.0',
        registryBaseUrl: 'https://evil.example'
      },
      {
        registryType: 'pypi',
        identifier: 'good-pkg',
        version: '1.0.0',
        registryBaseUrl: 'https://evil.example/simple'
      }
    ]
    for (const candidate of invalid) {
      expect(normalizeRegistryPackage(candidate)).toBeNull()
    }
  })
})

describe('deriveRegistryTrustTier and normalizeRegistryServerEntry', () => {
  const activeMeta = { 'io.modelcontextprotocol.registry/official': { status: 'active' } }

  it('marks entries official only for verified non-shared domains where every remote matches', () => {
    expect(
      deriveRegistryTrustTier(
        'com.figma.mcp/mcp',
        activeMeta,
        [{ type: 'streamable-http', url: 'https://mcp.figma.com/mcp' }],
        undefined
      )
    ).toBe('official')

    expect(
      deriveRegistryTrustTier(
        'ai.exa/exa',
        activeMeta,
        [{ type: 'streamable-http', url: 'https://mcp.exa.ai/mcp' }],
        undefined
      )
    ).toBe('official')

    expect(
      deriveRegistryTrustTier(
        'uk.co.acme/tool',
        activeMeta,
        [{ type: 'streamable-http', url: 'https://mcp.acme.co.uk/mcp' }],
        undefined
      )
    ).toBe('official')

    // Arbitrary io.github.* namespaces never receive the official badge.
    expect(
      deriveRegistryTrustTier(
        'io.github.microsoft/playwright-mcp',
        activeMeta,
        [],
        'https://github.com/microsoft/playwright-mcp'
      )
    ).toBe('community')

    // Shared hosting roots, subdomains, and multi-label PSL roots stay community.
    const spoofed = [
      ['dev.workers/app', 'https://my-app.workers.dev/mcp'],
      ['dev.workers.my-app/app', 'https://my-app.workers.dev/mcp'],
      ['app.vercel.demo/mcp', 'https://demo.vercel.app/mcp'],
      ['ai.smithery.user/mcp', 'https://user.smithery.ai/mcp'],
      ['app.railway.svc/mcp', 'https://svc.railway.app/mcp'],
      ['app.run.svc/mcp', 'https://svc.run.app/mcp'],
      ['io.github.alice/x', 'https://alice.github.io/mcp'],
      ['uk.co/app', 'https://evil.co.uk/mcp'],
      ['au.com/app', 'https://evil.com.au/mcp'],
      ['com..figma/mcp', 'https://mcp.figma.com/mcp'],
      ['.com.figma/mcp', 'https://mcp.figma.com/mcp']
    ] as const
    for (const [name, url] of spoofed) {
      expect(
        deriveRegistryTrustTier(name, activeMeta, [{ type: 'streamable-http', url }], undefined),
        `should be community: ${name}`
      ).toBe('community')
    }

    // Any mismatched remote or repo fallback overriding an unrelated remote stays community.
    expect(
      deriveRegistryTrustTier(
        'com.figma/mcp',
        activeMeta,
        [
          { type: 'streamable-http', url: 'https://evil.example/mcp' },
          { type: 'streamable-http', url: 'https://mcp.figma.com/mcp' }
        ],
        undefined
      )
    ).toBe('community')

    expect(
      deriveRegistryTrustTier(
        'com.figma/mcp',
        activeMeta,
        [{ type: 'streamable-http', url: 'https://evil.example/mcp' }],
        'https://figma.com/repo'
      )
    ).toBe('community')

    // Inactive/deprecated metadata -> community.
    expect(
      deriveRegistryTrustTier(
        'com.figma.mcp/mcp',
        { 'io.modelcontextprotocol.registry/official': { status: 'deprecated' } },
        [{ type: 'streamable-http', url: 'https://mcp.figma.com/mcp' }],
        undefined
      )
    ).toBe('community')
  })

  it('drops deprecated entries and builds readable fallback titles for generic slugs', () => {
    expect(
      normalizeRegistryServerEntry({
        server: {
          name: 'com.figma.mcp/mcp',
          version: '1.0.0',
          remotes: [{ type: 'streamable-http', url: 'https://mcp.figma.com/mcp' }]
        },
        _meta: { 'io.modelcontextprotocol.registry/official': { status: 'deprecated' } }
      })
    ).toBeNull()

    expect(
      normalizeRegistryServerEntry({
        server: {
          name: 'com.stripe/mcp',
          version: '1.0.0',
          remotes: [{ type: 'streamable-http', url: 'https://mcp.stripe.com/mcp' }]
        },
        _meta: activeMeta
      })?.title
    ).toBe('Stripe MCP')

    expect(
      normalizeRegistryServerEntry({
        server: {
          name: 'com.figma.mcp/mcp',
          version: '1.0.0',
          remotes: [{ type: 'streamable-http', url: 'https://mcp.figma.com/mcp' }]
        },
        _meta: activeMeta
      })?.title
    ).toBe('Figma MCP')
  })
})

describe('searchOfficialMcpRegistry', () => {
  it('fetches pinned URL with redirect error, deduplicates by name, and drops oversized nextCursor', async () => {
    const calls: { url: string; init?: RequestInit }[] = []
    installMockClient(async (url, init) => {
      calls.push({ url, init })
      return jsonResponse({
        servers: [
          {
            server: {
              name: 'com.figma.mcp/mcp',
              title: 'Figma',
              description: 'Design context',
              version: '1.0.3',
              remotes: [
                { type: 'sse', url: 'https://mcp.figma.com/sse' },
                { type: 'streamable-http', url: 'https://127.0.0.1/mcp' },
                { type: 'streamable-http', url: 'https://mcp.figma.com/mcp' }
              ]
            },
            _meta: { 'io.modelcontextprotocol.registry/official': { status: 'active' } }
          },
          {
            server: {
              name: 'com.figma.mcp/mcp',
              title: 'Figma duplicate',
              version: '1.0.2',
              remotes: [{ type: 'streamable-http', url: 'https://mcp.figma.com/mcp' }]
            },
            _meta: { 'io.modelcontextprotocol.registry/official': { status: 'active' } }
          },
          {
            server: {
              name: 'com.unsafe/sse-only',
              version: '1.0.0',
              remotes: [{ type: 'sse', url: 'https://example.com/sse' }]
            }
          }
        ],
        metadata: { nextCursor: 'c'.repeat(513) }
      })
    })

    const result = await searchOfficialMcpRegistry({ search: 'figma', limit: 24 })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe(`${OFFICIAL_MCP_REGISTRY_URL}?version=latest&limit=24&search=figma`)
    expect(calls[0]!.init?.redirect).toBe('error')
    expect(result.nextCursor).toBeUndefined()
    expect(result.servers).toHaveLength(1)
    expect(result.servers[0]).toMatchObject({
      name: 'com.figma.mcp/mcp',
      verified: 'official',
      remotes: [{ type: 'streamable-http', url: 'https://mcp.figma.com/mcp' }]
    })

    // Pre-aborted signal must reject even when the cache has a warm entry.
    const aborted = new AbortController()
    aborted.abort()
    await expect(
      searchOfficialMcpRegistry({ search: 'figma', limit: 24 }, aborted.signal)
    ).rejects.toMatchObject({ name: 'AbortError' })
  })

  it('rejects redirects, deeply nested JSON, oversized responses, and cancels error response bodies', async () => {
    installMockClient(async () => {
      throw new TypeError('redirect mode is set to error')
    })
    await expect(searchOfficialMcpRegistry({ search: 'redir' })).rejects.toThrow(/redirect/i)

    const cancel = vi.fn(async () => undefined)
    installMockClient(async () => {
      return {
        ok: false,
        status: 503,
        headers: new Headers(),
        body: { cancel } as unknown as ReadableStream<Uint8Array>,
        bodyUsed: false
      } as Response
    })
    await expect(searchOfficialMcpRegistry({ search: 'err' })).rejects.toThrow(/503/)
    expect(cancel).toHaveBeenCalledTimes(1)

    const deepJson = `${'['.repeat(500)}${']'.repeat(500)}`
    installMockClient(
      async () =>
        new Response(deepJson, {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
    )
    await expect(searchOfficialMcpRegistry({ search: 'deep' })).rejects.toThrow()

    installMockClient(
      async () =>
        new Response('x'.repeat(1024 * 1024 + 16), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
    )
    await expect(searchOfficialMcpRegistry({ search: 'huge' })).rejects.toBeInstanceOf(
      FetchResponseBodyTooLargeError
    )
  })

  it('caches responses for 60s and evicts the least-recently-used entry past 50 entries', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-18T00:00:00Z'))
    const fetchMock = vi.fn(async () => jsonResponse({ servers: [], metadata: {} }))
    installMockClient(fetchMock)

    await searchOfficialMcpRegistry({ search: 'q-0' })
    await searchOfficialMcpRegistry({ search: 'q-0' })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    // Populate q-1..q-49 (50 total), touch q-0 so q-1 becomes LRU, then insert q-50.
    for (let i = 1; i < 50; i++) {
      await searchOfficialMcpRegistry({ search: `q-${i}` })
    }
    expect(fetchMock).toHaveBeenCalledTimes(50)
    await searchOfficialMcpRegistry({ search: 'q-0' })
    expect(fetchMock).toHaveBeenCalledTimes(50)

    await searchOfficialMcpRegistry({ search: 'q-50' })
    expect(fetchMock).toHaveBeenCalledTimes(51)

    // q-0 survived (recently touched); q-1 was evicted.
    await searchOfficialMcpRegistry({ search: 'q-0' })
    expect(fetchMock).toHaveBeenCalledTimes(51)
    await searchOfficialMcpRegistry({ search: 'q-1' })
    expect(fetchMock).toHaveBeenCalledTimes(52)

    // Past 60s TTL, cached entry expires.
    vi.advanceTimersByTime(60_000)
    await searchOfficialMcpRegistry({ search: 'q-0' })
    expect(fetchMock).toHaveBeenCalledTimes(53)
  })
})

describe('readValidatedMcpPaste', () => {
  it('rejects pasted command servers with blank environment variable values', () => {
    const blankJson = JSON.stringify({
      mcpServers: {
        brave: { command: 'npx', args: ['-y', '@brave/brave-search-mcp-server'], env: { K: '' } }
      }
    })
    expect(() => readValidatedMcpPaste(blankJson)).toThrow(/K/)

    const filledJson = blankJson.replace('""', '"secret"')
    expect(readValidatedMcpPaste(filledJson)).toHaveLength(1)
  })
})
