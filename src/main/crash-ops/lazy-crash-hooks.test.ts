import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { listCrashEnvelopes } from './crash-ring-buffer'
import { captureCrashOpsError, installLazyCrashOpsHooks } from './lazy-crash-hooks'

const tempDirs: string[] = []

async function createTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ceruden-lazy-hooks-'))
  tempDirs.push(dir)
  return dir
}

afterEach(async () => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir) {
      await fs.rm(dir, { recursive: true, force: true })
    }
  }
})

describe('lazy-crash-hooks', () => {
  it('captures scrubbed crash envelopes lazily when an error fires', async () => {
    const dir = path.join(await createTempDir(), 'crash-reports')
    const error = Object.assign(new Error('boom with sk-live-secret123456789012345'), {
      code: 'EFAULT'
    })

    await captureCrashOpsError('fast-window-engine', 'uncaughtException', error, {
      dir,
      timestampMs: 1_735_520_000_000
    })

    const envelopes = await listCrashEnvelopes({ dir })
    expect(envelopes).toHaveLength(1)
    expect(envelopes[0]?.role).toBe('fast-window-engine')
    expect(envelopes[0]?.kind).toBe('uncaughtException')
    expect(envelopes[0]?.errorCode).toBe('EFAULT')
    expect(envelopes[0]?.errorMessage).not.toContain('sk-live-secret123456789012345')
  })

  it('installs and uninstalls uncaughtException and unhandledRejection listeners cleanly', () => {
    const beforeUncaught = process.listenerCount('uncaughtException')
    const beforeRejection = process.listenerCount('unhandledRejection')
    const exitProcess = vi.fn()

    const uninstall = installLazyCrashOpsHooks('fast-window-engine', {
      now: () => 1_735_520_000_000,
      exitProcess
    })

    expect(process.listenerCount('uncaughtException')).toBe(beforeUncaught + 1)
    expect(process.listenerCount('unhandledRejection')).toBe(beforeRejection + 1)

    uninstall()

    expect(process.listenerCount('uncaughtException')).toBe(beforeUncaught)
    expect(process.listenerCount('unhandledRejection')).toBe(beforeRejection)
    expect(exitProcess).not.toHaveBeenCalled()
  })
})
