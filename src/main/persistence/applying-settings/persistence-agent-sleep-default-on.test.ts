import {
  closeTestStores,
  createStore,
  readPersistedState,
  testState,
  writeDataFile
} from '../persistence-test-harness'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { rmSync, mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { getDefaultPersistedState } from '../../../shared/ceruden-profiles/constants'

vi.mock('electron', () => ({
  app: { getPath: () => testState.dir },
  safeStorage: {
    isEncryptionAvailable: () => true,
    encryptString: (plaintext: string) => Buffer.from(plaintext, 'utf-8'),
    decryptString: (ciphertext: Buffer) => ciphertext.toString('utf-8')
  }
}))

vi.mock('../../telemetry/client', () => ({ track: vi.fn() }))

// Every pre-rollout profile persisted the old default, so a saved false carries no choice.
function writeProfileSettings(settings: Record<string, unknown>): void {
  const defaults = getDefaultPersistedState(testState.dir)
  const {
    experimentalAgentHibernationDefaultedOn: _guard,
    experimentalAgentHibernation: _setting,
    ...rest
  } = defaults.settings
  writeDataFile({ ...defaults, settings: { ...rest, ...settings } })
}

describe('Agent sleep default-on rollout', () => {
  beforeEach(() => {
    testState.dir = mkdtempSync(join(tmpdir(), 'ceruden-agent-sleep-default-'))
  })

  afterEach(async () => {
    await closeTestStores()
    rmSync(testState.dir, { recursive: true, force: true })
  })

  it('is on for a fresh profile', async () => {
    const store = await createStore()
    expect(store.getSettings().experimentalAgentHibernation).toBe(true)
  })

  it('turns on a pre-rollout saved false once and persists the guard', async () => {
    writeProfileSettings({ experimentalAgentHibernation: false })
    const store = await createStore()
    expect(store.getSettings().experimentalAgentHibernation).toBe(true)
    await store.flushPendingOrThrowAsync()
    expect(readPersistedState().settings).toMatchObject({
      experimentalAgentHibernation: true,
      experimentalAgentHibernationDefaultedOn: true
    })
  })

  it('keeps an opt-out made after the rollout across restarts', async () => {
    writeProfileSettings({ experimentalAgentHibernation: false })
    const first = await createStore()
    first.updateSettings({ experimentalAgentHibernation: false })
    await first.flushPendingOrThrowAsync()
    await closeTestStores()

    const second = await createStore()
    expect(second.getSettings().experimentalAgentHibernation).toBe(false)
  })

  it('keeps a saved false once the guard is stamped', async () => {
    writeProfileSettings({
      experimentalAgentHibernation: false,
      experimentalAgentHibernationDefaultedOn: true
    })
    const store = await createStore()
    expect(store.getSettings().experimentalAgentHibernation).toBe(false)
  })
})
