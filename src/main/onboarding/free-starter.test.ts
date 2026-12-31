import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FREE_STARTER_AGENT, FREE_STARTER_MODEL } from '../../shared/onboarding/free-starter'
import {
  classifyFreeStarterFailure,
  setupFreeStarter,
  waitForManagedCliInstall,
  type FreeStarterInstallationLike
} from './free-starter'
import { ensureOpenCodeFreeStarterConfig } from './free-starter-config'

const tempRoots: string[] = []

async function makeTempHome(prefix: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), prefix))
  tempRoots.push(dir)
  return dir
}

afterEach(async () => {
  await Promise.all(tempRoots.splice(0).map((dir) => rm(dir, { recursive: true, force: true })))
})

describe('ensureOpenCodeFreeStarterConfig', () => {
  it('creates opencode.json with the free starter model on a fresh host without touching other agent dirs', async () => {
    const home = await makeTempHome('ceruden-free-starter-fresh-')
    const claudeDir = join(home, '.claude')
    const codexDir = join(home, '.codex')
    await mkdir(claudeDir, { recursive: true })
    await mkdir(codexDir, { recursive: true })
    await writeFile(join(claudeDir, 'credentials.json'), '{"token":"keep-claude"}', 'utf8')
    await writeFile(join(codexDir, 'auth.json'), '{"token":"keep-codex"}', 'utf8')

    const result = await ensureOpenCodeFreeStarterConfig({
      env: {},
      homeDirectory: home
    })

    expect(result.action).toBe('created')
    expect(result.model).toBe(FREE_STARTER_MODEL)
    const written: unknown = JSON.parse(await readFile(result.configPath, 'utf8'))
    expect(written).toEqual({ model: FREE_STARTER_MODEL })
    expect(await readFile(join(claudeDir, 'credentials.json'), 'utf8')).toBe(
      '{"token":"keep-claude"}'
    )
    expect(await readFile(join(codexDir, 'auth.json'), 'utf8')).toBe('{"token":"keep-codex"}')
  })

  it('never overwrites an existing OpenCode model or provider config or auth credentials', async () => {
    const home = await makeTempHome('ceruden-free-starter-existing-')
    const configDir = join(home, '.config', 'opencode')
    const dataDir = join(home, '.local', 'share', 'opencode')
    await mkdir(configDir, { recursive: true })
    await mkdir(dataDir, { recursive: true })
    const originalConfig = JSON.stringify({ model: 'anthropic/claude-sonnet-4-6', theme: 'dark' })
    const originalAuth = JSON.stringify({ anthropic: { apiKey: 'sk-existing-secret' } })
    await writeFile(join(configDir, 'opencode.json'), originalConfig, 'utf8')
    await writeFile(join(dataDir, 'auth.json'), originalAuth, 'utf8')

    const result = await ensureOpenCodeFreeStarterConfig({
      env: {},
      homeDirectory: home
    })

    expect(result.action).toBe('preserved')
    expect(result.model).toBe('anthropic/claude-sonnet-4-6')
    expect(await readFile(join(configDir, 'opencode.json'), 'utf8')).toBe(originalConfig)
    expect(await readFile(join(dataDir, 'auth.json'), 'utf8')).toBe(originalAuth)
  })

  it('preserves existing provider-only or jsonc user configs untouched', async () => {
    const home = await makeTempHome('ceruden-free-starter-jsonc-')
    const configDir = join(home, '.config', 'opencode')
    await mkdir(configDir, { recursive: true })
    const jsonc = '// user comments\n{"provider":{"openai":{"options":{"apiKey":"keep"}}}}\n'
    await writeFile(join(configDir, 'opencode.jsonc'), jsonc, 'utf8')

    const result = await ensureOpenCodeFreeStarterConfig({
      env: {},
      homeDirectory: home
    })

    expect(result.action).toBe('preserved')
    expect(await readFile(join(configDir, 'opencode.jsonc'), 'utf8')).toBe(jsonc)
  })

  it('merges starter model into an existing plain opencode.json that has no model or provider set', async () => {
    const home = await makeTempHome('ceruden-free-starter-merge-')
    const configDir = join(home, '.config', 'opencode')
    await mkdir(configDir, { recursive: true })
    await writeFile(join(configDir, 'opencode.json'), '{"autoupdate":false}\n', 'utf8')

    const result = await ensureOpenCodeFreeStarterConfig({
      env: {},
      homeDirectory: home
    })

    expect(result.action).toBe('updated')
    expect(JSON.parse(await readFile(result.configPath, 'utf8'))).toEqual({
      autoupdate: false,
      model: FREE_STARTER_MODEL
    })
  })
})

describe('setupFreeStarter', () => {
  it('is idempotent when OpenCode is already installed externally and skips downloading', async () => {
    const home = await makeTempHome('ceruden-free-starter-idempotent-')
    const installAndWait = vi.fn()
    const setDefaultAgentIfUnset = vi.fn()

    const result = await setupFreeStarter({
      getInstallationStatus: async () => ({ available: true, source: 'external' }),
      installAndWait,
      ensureConfig: (model) =>
        ensureOpenCodeFreeStarterConfig({ env: {}, homeDirectory: home, model }),
      refreshAgents: async () => ['opencode'],
      setDefaultAgentIfUnset
    })

    expect(installAndWait).not.toHaveBeenCalled()
    expect(setDefaultAgentIfUnset).toHaveBeenCalledWith(FREE_STARTER_AGENT)
    expect(result).toEqual({
      ok: true,
      agent: FREE_STARTER_AGENT,
      model: FREE_STARTER_MODEL,
      installedNow: false,
      source: 'external',
      configAction: 'created',
      agents: ['opencode']
    })

    const second = await setupFreeStarter({
      getInstallationStatus: async () => ({ available: true, source: 'external' }),
      installAndWait,
      ensureConfig: (model) =>
        ensureOpenCodeFreeStarterConfig({ env: {}, homeDirectory: home, model }),
      refreshAgents: async () => ['opencode']
    })

    expect(second).toMatchObject({
      ok: true,
      installedNow: false,
      configAction: 'preserved',
      model: FREE_STARTER_MODEL
    })
  })

  it('installs OpenCode when missing and returns ready starter state', async () => {
    const home = await makeTempHome('ceruden-free-starter-install-')
    const installAndWait = vi.fn(async () => ({ phase: 'succeeded' as const }))

    const result = await setupFreeStarter({
      getInstallationStatus: async () => ({ available: true, source: null }),
      installAndWait,
      ensureConfig: (model) =>
        ensureOpenCodeFreeStarterConfig({ env: {}, homeDirectory: home, model }),
      refreshAgents: async () => ['opencode']
    })

    expect(installAndWait).toHaveBeenCalledTimes(1)
    expect(result).toEqual({
      ok: true,
      agent: FREE_STARTER_AGENT,
      model: FREE_STARTER_MODEL,
      installedNow: true,
      source: 'managed',
      configAction: 'created',
      agents: ['opencode']
    })
  })

  it('fails gracefully with a clear retryable offline message when offline', async () => {
    const ensureConfig = vi.fn()
    const refreshAgents = vi.fn()

    const result = await setupFreeStarter({
      getInstallationStatus: async () => ({ available: true, source: null }),
      installAndWait: async () => ({
        phase: 'failed',
        error: 'getaddrinfo ENOTFOUND github.com'
      }),
      ensureConfig,
      refreshAgents
    })

    expect(ensureConfig).not.toHaveBeenCalled()
    expect(refreshAgents).not.toHaveBeenCalled()
    expect(result).toMatchObject({
      ok: false,
      code: 'offline',
      retryable: true
    })
    if (!result.ok) {
      expect(result.message).toMatch(/offline/i)
      expect(result.message).toMatch(/Claude Code, Codex, or Gemini/i)
    }
  })

  it('classifies network errors and handles unsupported platforms cleanly', async () => {
    expect(classifyFreeStarterFailure('fetch failed: ECONNREFUSED').code).toBe('offline')
    expect(classifyFreeStarterFailure('checksum mismatch').code).toBe('install_failed')

    const result = await setupFreeStarter({
      getInstallationStatus: async () => ({ available: false, source: null }),
      installAndWait: vi.fn(),
      refreshAgents: vi.fn()
    })

    expect(result).toMatchObject({
      ok: false,
      code: 'unsupported_platform',
      retryable: false
    })
  })

  it('waits event-driven for managed CLI installation and supports abort cancellation', async () => {
    const listeners = new Set<() => void>()
    let phase: 'downloading' | 'succeeded' | 'cancelled' = 'downloading'
    const cancel = vi.fn(async () => {
      phase = 'cancelled'
      for (const listener of listeners) {
        listener()
      }
      return {
        id: 'op-1',
        kind: 'install' as const,
        phase: 'cancelled' as const,
        downloadedBytes: 0,
        totalBytes: null
      }
    })
    const installation: FreeStarterInstallationLike = {
      install: () => ({
        id: 'op-1',
        kind: 'install',
        phase: 'downloading',
        downloadedBytes: 0,
        totalBytes: null
      }),
      status: async () => ({
        agent: 'opencode',
        program: 'cli',
        revision: 1,
        available: true,
        version: '2.0.0',
        installedVersion: phase === 'succeeded' ? '2.0.0' : null,
        installedCurrent: phase === 'succeeded',
        canRemove: false,
        source: phase === 'succeeded' ? 'managed' : null,
        operation: {
          id: 'op-1',
          kind: 'install',
          phase,
          downloadedBytes: 0,
          totalBytes: null
        }
      }),
      cancel,
      subscribe: (listener) => {
        listeners.add(listener)
        return () => listeners.delete(listener)
      }
    }

    const controller = new AbortController()
    const pending = waitForManagedCliInstall(installation, controller.signal)
    controller.abort()
    await expect(pending).resolves.toEqual({ phase: 'cancelled' })
    expect(cancel).toHaveBeenCalledWith('op-1')
    expect(listeners.size).toBe(0)
  })
})
