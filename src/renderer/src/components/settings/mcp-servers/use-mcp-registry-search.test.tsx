// @vitest-environment happy-dom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type {
  McpRegistrySearchResult,
  McpRegistryServer
} from '../../../../../shared/mcp-servers/mcp-registry-types'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { McpServerView } from '@/runtime/mcp-servers/mcp-servers-client'
import { installedRegistryServer } from './McpRegistrySection'
import { safeRegistryServerName } from './mcp-add-dialog-presets'
import { useMcpRegistrySearch } from './use-mcp-registry-search'

const { searchMock } = vi.hoisted(() => ({ searchMock: vi.fn() }))

vi.mock('@/runtime/mcp-servers/mcp-servers-client', () => ({
  searchMcpRegistry: (...args: unknown[]) => searchMock(...args)
}))

const LOCAL: RuntimeClientTarget = { kind: 'local' }
const REMOTE: RuntimeClientTarget = { kind: 'environment', environmentId: 'env-2' }

function makeServer(name: string, title = name): McpRegistryServer {
  return {
    name,
    title,
    description: '',
    version: '1.0.0',
    verified: 'community',
    remotes: [{ type: 'streamable-http', url: `https://${name.replace('/', '.')}.example/mcp` }],
    packages: []
  }
}

function makeInstalled(
  overrides: Partial<McpServerView> & Pick<McpServerView, 'id' | 'name' | 'detail' | 'transport'>
): McpServerView {
  return {
    remote: false,
    agentsOff: [],
    workspaces: { later: true, on: [], off: [] },
    sharedProcess: false,
    ...overrides
  }
}

beforeEach(() => {
  searchMock.mockReset()
  vi.useFakeTimers()
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('useMcpRegistrySearch', () => {
  it('ignores late responses after enabled turns false and resets unsupported on target switch', async () => {
    let resolveFirst!: (value: McpRegistrySearchResult) => void
    searchMock.mockImplementationOnce(
      () =>
        new Promise<McpRegistrySearchResult>((resolve) => {
          resolveFirst = resolve
        })
    )

    const { result, rerender } = renderHook(
      ({
        target,
        enabled,
        query
      }: {
        target: RuntimeClientTarget
        enabled: boolean
        query: string
      }) => useMcpRegistrySearch(target, enabled, query),
      { initialProps: { target: LOCAL as RuntimeClientTarget, enabled: true, query: 'fi' } }
    )
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(searchMock).toHaveBeenCalledTimes(1)

    rerender({ target: LOCAL, enabled: false, query: 'fi' })
    await act(async () => {
      resolveFirst({ servers: [makeServer('com.acme/stale')], nextCursor: 'c1' })
      await Promise.resolve()
    })
    expect(result.current.servers).toEqual([])
    expect(result.current.nextCursor).toBeUndefined()
    expect(result.current.error).toBeNull()

    // Mark LOCAL unsupported, disable, then switch to REMOTE: unsupported resets immediately.
    searchMock.mockResolvedValueOnce({ servers: [], unsupported: true })
    rerender({ target: LOCAL, enabled: true, query: 'fi' })
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(result.current.unsupported).toBe(true)

    rerender({ target: LOCAL, enabled: false, query: '' })
    rerender({ target: REMOTE, enabled: false, query: '' })
    expect(result.current.unsupported).toBe(false)
  })

  it('deduplicates page 1 and preserves loaded servers when loadMore fails', async () => {
    searchMock.mockResolvedValueOnce({
      servers: [makeServer('com.acme/a'), makeServer('com.acme/a')],
      nextCursor: 'cursor-1'
    })
    const { result } = renderHook(() => useMcpRegistrySearch(LOCAL, true, ''))
    await act(async () => {
      await vi.advanceTimersByTimeAsync(300)
    })
    expect(result.current.servers.map((s) => s.name)).toEqual(['com.acme/a'])
    expect(result.current.onLoadMore).toBeDefined()

    searchMock.mockRejectedValueOnce(new Error('network down'))
    await act(async () => {
      result.current.onLoadMore?.()
      await Promise.resolve()
    })
    expect(result.current.servers.map((s) => s.name)).toEqual(['com.acme/a'])
    expect(result.current.error).toBeNull()
    expect(result.current.loadMoreError).toBe('network down')
    expect(result.current.onLoadMore).toBeDefined()
  })
})

describe('installedRegistryServer and safeRegistryServerName', () => {
  it('matches package-only entries by package identifier instead of colliding slug and canonicalizes remote URLs', () => {
    const installedPkg = makeInstalled({
      id: 'srv-1',
      name: 'stripe-mcp',
      transport: 'command',
      detail: 'npx -y @alterai/stripe-mcp@1.0.0'
    })
    const installedHttp = makeInstalled({
      id: 'srv-2',
      name: 'figma-custom',
      transport: 'http',
      detail: 'https://MCP.FIGMA.COM:443/mcp/'
    })
    const installedHttpSlugCollision = makeInstalled({
      id: 'srv-3',
      name: 'other-pkg',
      transport: 'http',
      detail: 'https://other.example/mcp'
    })
    const servers = [installedPkg, installedHttp, installedHttpSlugCollision]

    const pkgA: McpRegistryServer = {
      name: 'io.github.AlterAIDev/stripe-mcp',
      title: 'Stripe A',
      description: '',
      version: '2.0.0',
      verified: 'community',
      remotes: [],
      packages: [
        {
          registryType: 'npm',
          identifier: '@alterai/stripe-mcp',
          version: '2.0.0',
          command: 'npx',
          args: ['-y', '@alterai/stripe-mcp@2.0.0'],
          envKeys: []
        }
      ]
    }
    const pkgB: McpRegistryServer = {
      ...pkgA,
      name: 'io.github.mrfentmen/stripe-mcp',
      packages: [
        {
          ...pkgA.packages[0]!,
          identifier: 'mrfentmen-stripe-mcp',
          args: ['-y', 'mrfentmen-stripe-mcp@2.0.0']
        }
      ]
    }
    const pkgHttpCollision: McpRegistryServer = {
      ...pkgA,
      name: 'io.github.someone/other-pkg',
      packages: [{ ...pkgA.packages[0]!, identifier: 'other-pkg', args: ['-y', 'other-pkg@2.0.0'] }]
    }
    const remoteEntry: McpRegistryServer = {
      name: 'com.figma.mcp/mcp',
      title: 'Figma',
      description: '',
      version: '1.0.0',
      verified: 'official',
      remotes: [{ type: 'streamable-http', url: 'https://mcp.figma.com/mcp' }],
      packages: []
    }

    expect(installedRegistryServer(pkgA, servers)?.id).toBe('srv-1')
    expect(installedRegistryServer(pkgB, servers)).toBeUndefined()
    expect(installedRegistryServer(pkgHttpCollision, servers)).toBeUndefined()
    expect(installedRegistryServer(remoteEntry, servers)?.id).toBe('srv-2')
    expect(safeRegistryServerName('com.foo/_bar', [])).toBe('bar')
    expect(safeRegistryServerName(`com.foo/${'a'.repeat(80)}`, [])).toHaveLength(48)
  })
})
