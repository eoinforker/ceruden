import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { ACP_REGISTRY_CDN_BASE } from '../../../shared/acp/acp-registry-types'
import {
  filterAcpRegistryItems,
  normalizeAcpBinaryMemberPath,
  parseAcpRegistryDocument,
  resolveAcpRegistryLaunches
} from '../../../shared/acp/acp-registry-catalog'
import { AcpRegistryClient } from './acp-registry-client'
import {
  installAcpRegistryAgent,
  readInstalledAcpRegistryAgents,
  removeAcpRegistryAgent,
  type AcpRegistrySettingsStore
} from './acp-registry-installer'
import { buildAcpRegistryCatalogItems } from './acp-registry-service'

const tempDirs: string[] = []

async function createTempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ceruden-acp-registry-test-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('ACP Registry parsing, validation, search, offline fallback, and registration', () => {
  it('parses valid entries, normalizes relative icons, strips unsafe URLs, and skips malformed rows', () => {
    const doc = parseAcpRegistryDocument({
      version: '1.0.0',
      agents: [
        {
          id: 'gemini',
          name: 'Gemini CLI',
          version: '0.74.1',
          description: 'Google CLI for Gemini',
          repository: 'https://github.com/google-gemini/gemini-cli',
          website: 'javascript:alert(1)',
          icon: 'gemini.svg',
          distribution: {
            npx: {
              package: '@google/gemini-cli@0.74.1',
              args: ['--experimental-acp']
            }
          }
        },
        {
          id: 'fast-agent',
          name: 'fast-agent',
          version: '0.11.10',
          description: 'Python ACP coding agent',
          icon: 'https://cdn.agentclientprotocol.com/registry/v1/latest/fast-agent.svg',
          distribution: {
            uvx: {
              package: 'fast-agent-mcp@0.11.10',
              args: ['--acp']
            }
          }
        },
        {
          id: 'unsafe-bin',
          name: 'Unsafe Bin',
          version: '1.0.0',
          description: 'Contains path traversal command',
          distribution: {
            binary: {
              'linux-x86_64': {
                archive: 'https://example.com/unsafe.tar.gz',
                cmd: '../../bin/sh'
              }
            }
          }
        },
        {
          id: 'INVALID_ID',
          name: 'Broken',
          version: '1.0.0',
          description: 'Invalid id format',
          distribution: { npx: { package: 'broken' } }
        },
        {
          id: 'no-dist',
          name: 'No Dist',
          version: '1.0.0',
          description: 'Missing distributions',
          distribution: {}
        }
      ]
    })

    expect(doc.version).toBe('1.0.0')
    expect(doc.agents.map((agent) => agent.id)).toEqual(['gemini', 'fast-agent', 'unsafe-bin'])
    expect(doc.agents[0]?.icon).toBe(`${ACP_REGISTRY_CDN_BASE}gemini.svg`)
    expect(doc.agents[0]?.website).toBeUndefined()

    expect(normalizeAcpBinaryMemberPath('./bin/agent')).toBe('bin/agent')
    expect(normalizeAcpBinaryMemberPath('../escape')).toBeNull()
    expect(normalizeAcpBinaryMemberPath('/usr/bin/sh')).toBeNull()
    expect(normalizeAcpBinaryMemberPath('C:\\agent.exe')).toBeNull()

    const unsafeLaunches = resolveAcpRegistryLaunches(doc.agents[2]!, 'linux-x86_64')
    expect(unsafeLaunches.recommendedLaunch?.supportedOnHost).toBe(false)
  })

  it('filters catalog items by query across name, ID, package, description, and distribution kind', () => {
    const doc = parseAcpRegistryDocument({
      version: '1.0.0',
      agents: [
        {
          id: 'gemini',
          name: 'Gemini CLI',
          version: '0.74.1',
          description: 'Google CLI for Gemini',
          distribution: {
            npx: { package: '@google/gemini-cli@0.74.1', args: ['--experimental-acp'] }
          }
        },
        {
          id: 'fast-agent',
          name: 'fast-agent',
          version: '0.11.10',
          description: 'Python workflow agent',
          distribution: {
            uvx: { package: 'fast-agent-mcp@0.11.10', args: ['--acp'] }
          }
        },
        {
          id: 'goose',
          name: 'goose',
          version: '1.64.0',
          description: 'Local open source engineering agent',
          distribution: {
            binary: {
              'linux-x86_64': {
                archive: 'https://example.com/goose.tar.gz',
                cmd: './goose',
                args: ['acp']
              }
            }
          }
        }
      ]
    })

    const items = buildAcpRegistryCatalogItems({
      document: doc,
      hostTarget: 'linux-x86_64',
      installedRecords: [],
      detectedCerudenAgents: new Set(['gemini'])
    })

    expect(filterAcpRegistryItems(items, { query: 'python' }).map((i) => i.entry.id)).toEqual([
      'fast-agent'
    ])
    expect(
      filterAcpRegistryItems(items, { query: '@google/gemini' }).map((i) => i.entry.id)
    ).toEqual(['gemini'])
    expect(filterAcpRegistryItems(items, { distribution: 'uvx' }).map((i) => i.entry.id)).toEqual([
      'fast-agent'
    ])
    expect(
      filterAcpRegistryItems(items, { distribution: 'binary' }).map((i) => i.entry.id)
    ).toEqual(['goose'])
    expect(filterAcpRegistryItems(items, { installedOnly: true }).map((i) => i.entry.id)).toEqual([
      'gemini'
    ])
  })

  it('caches live fetches to disk and degrades gracefully to disk cache or built-in offline fallback', async () => {
    const dir = await createTempDir()
    const cacheFile = join(dir, 'catalog-cache.json')
    let fetchCount = 0

    const livePayload = {
      version: '1.0.0',
      agents: [
        {
          id: 'cline',
          name: 'Cline',
          version: '3.0.77',
          description: 'Autonomous coding CLI',
          distribution: { npx: { package: 'cline@3.0.77', args: ['--acp'] } }
        }
      ]
    }

    const client = new AcpRegistryClient({
      cacheFilePath: () => cacheFile,
      fetcher: async () => {
        fetchCount += 1
        return new Response(JSON.stringify(livePayload), {
          status: 200,
          headers: { 'content-type': 'application/json' }
        })
      }
    })

    const first = await client.fetchCatalog()
    expect(first.source).toBe('live')
    expect(first.offline).toBe(false)
    expect(first.document.agents.map((a) => a.id)).toEqual(['cline'])
    expect(fetchCount).toBe(1)

    const second = await client.fetchCatalog()
    expect(second.source).toBe('live')
    expect(fetchCount).toBe(1)

    // Cold client with network down reads the persisted disk cache instead of failing.
    const offlineCachedClient = new AcpRegistryClient({
      cacheFilePath: () => cacheFile,
      fetcher: async () => {
        throw new Error('ENOTFOUND')
      }
    })
    const cachedResult = await offlineCachedClient.fetchCatalog()
    expect(cachedResult.source).toBe('cache')
    expect(cachedResult.offline).toBe(true)
    expect(cachedResult.document.agents.map((a) => a.id)).toEqual(['cline'])

    // Cold client with no cache and network down returns built-in fallback covering npx, uvx, binary.
    const fallbackClient = new AcpRegistryClient({
      cacheFilePath: () => join(dir, 'missing-cache.json'),
      fetcher: async () => {
        throw new Error('offline')
      }
    })
    const fallbackResult = await fallbackClient.fetchCatalog()
    expect(fallbackResult.source).toBe('fallback')
    expect(fallbackResult.offline).toBe(true)
    expect(fallbackResult.document.agents.some((a) => Boolean(a.distribution.npx))).toBe(true)
    expect(fallbackResult.document.agents.some((a) => Boolean(a.distribution.uvx))).toBe(true)
    expect(fallbackResult.document.agents.some((a) => Boolean(a.distribution.binary))).toBe(true)
  })

  it('registers installed registry agents in profile storage and Ceruden settings, then cleans up on remove', async () => {
    const dir = await createTempDir()
    const state: ReturnType<AcpRegistrySettingsStore['getSettings']> = {
      disabledTuiAgents: ['gemini'],
      agentCmdOverrides: { claude: '/custom/claude' },
      agentDefaultEnv: {}
    }
    const store: AcpRegistrySettingsStore = {
      getSettings: () => state,
      updateSettings: (updates) => {
        if (updates.disabledTuiAgents !== undefined) {
          state.disabledTuiAgents = updates.disabledTuiAgents
        }
        if (updates.agentCmdOverrides !== undefined) {
          state.agentCmdOverrides = updates.agentCmdOverrides
        }
        if (updates.agentDefaultEnv !== undefined) {
          state.agentDefaultEnv = updates.agentDefaultEnv
        }
      }
    }

    const doc = parseAcpRegistryDocument({
      version: '1.0.0',
      agents: [
        {
          id: 'gemini',
          name: 'Gemini CLI',
          version: '0.74.1',
          description: 'Google CLI for Gemini',
          distribution: {
            npx: {
              package: '@google/gemini-cli@0.74.1',
              args: ['--experimental-acp'],
              env: { GEMINI_ACP: '1' }
            }
          }
        }
      ]
    })

    const installed = await installAcpRegistryAgent({
      entry: doc.agents[0]!,
      distributionKind: 'npx',
      preparePackage: false,
      userDataPath: dir,
      store,
      detectedCerudenAgents: new Set(),
      hostTarget: 'linux-x86_64'
    })

    expect(installed.ok).toBe(true)
    expect(installed.cerudenAgentId).toBe('gemini')
    expect(installed.record?.displayCommand).toBe(
      'npx -y @google/gemini-cli@0.74.1 --experimental-acp'
    )
    expect(state.disabledTuiAgents).toEqual([])
    expect(state.agentCmdOverrides.gemini).toBe('npx -y @google/gemini-cli@0.74.1')
    expect(state.agentCmdOverrides.claude).toBe('/custom/claude')
    expect(state.agentDefaultEnv?.gemini).toEqual({ GEMINI_ACP: '1' })

    const persisted = await readInstalledAcpRegistryAgents(dir)
    expect(persisted).toHaveLength(1)
    expect(persisted[0]?.id).toBe('gemini')

    const removed = await removeAcpRegistryAgent({ id: 'gemini', userDataPath: dir, store })
    expect(removed.ok).toBe(true)
    expect(state.agentCmdOverrides.gemini).toBeUndefined()
    expect(state.agentCmdOverrides.claude).toBe('/custom/claude')
    expect(await readInstalledAcpRegistryAgents(dir)).toEqual([])
  })
})
