import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { CERUDEND_LOCK_FILE_NAME } from '../../cerudend/instance-lock/cerudend-instance-lock'
import {
  FAST_WINDOW_HANDOVER_REQUEST_FILENAME,
  readFastWindowLockHolder,
  requestFastWindowHandover,
  watchFastWindowHandover
} from './fast-window-handover'

const tempDirs: string[] = []

function makeTempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'ceruden-fast-handover-'))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true })
  }
})

describe('fast-window-handover', () => {
  it('ignores mismatched pid/nonce requests and fires once on exact match', async () => {
    const dir = makeTempDir()
    const reqPath = join(dir, FAST_WINDOW_HANDOVER_REQUEST_FILENAME)
    let calls = 0
    const watcher = watchFastWindowHandover({
      userDataPath: dir,
      pid: 4242,
      nonce: 'nonce-a',
      onHandover: () => {
        calls += 1
      }
    })
    try {
      writeFileSync(reqPath, JSON.stringify({ pid: 4242, nonce: 'wrong-nonce' }))
      await watcher.checkNow()
      expect(calls).toBe(0)
      expect(existsSync(reqPath)).toBe(true)

      writeFileSync(reqPath, JSON.stringify({ pid: 9999, nonce: 'nonce-a' }))
      await watcher.checkNow()
      expect(calls).toBe(0)

      writeFileSync(reqPath, JSON.stringify({ pid: 4242, nonce: 'nonce-a' }))
      await watcher.checkNow()
      await watcher.checkNow()
      expect(calls).toBe(1)
      expect(existsSync(reqPath)).toBe(false)
    } finally {
      watcher.close()
    }
  })

  it('recognizes only behindFastWindow lock holders of the same identity', () => {
    const dir = makeTempDir()
    const lockPath = join(dir, CERUDEND_LOCK_FILE_NAME)
    const base = {
      pid: process.pid + 100_000,
      startedAtMs: 1_700_000_000_000,
      identity: '1001',
      version: '1.4.225',
      acquiredAt: '2026-01-01T00:00:00.000Z',
      nonce: 'lock-1',
      role: 'cerudend'
    }

    writeFileSync(lockPath, JSON.stringify(base))
    expect(readFastWindowLockHolder(dir, '1001')).toBeNull()

    writeFileSync(lockPath, JSON.stringify({ ...base, behindFastWindow: true }))
    expect(readFastWindowLockHolder(dir, '9999')).toBeNull()
    expect(readFastWindowLockHolder(dir, '1001')?.nonce).toBe('lock-1')
  })

  it('writes handover request, waits for lock acquisition, and cleans up request file', async () => {
    const dir = makeTempDir()
    const reqPath = join(dir, FAST_WINDOW_HANDOVER_REQUEST_FILENAME)
    let attempts = 0
    const result = await requestFastWindowHandover({
      userDataPath: dir,
      holder: {
        pid: process.pid + 100_000,
        startedAtMs: 1_700_000_000_000,
        identity: '1001',
        version: '1.4.225',
        acquiredAt: '2026-01-01T00:00:00.000Z',
        nonce: 'lock-2',
        role: 'cerudend',
        behindFastWindow: true
      },
      retryAcquire: () => {
        attempts += 1
        return attempts >= 2 ? { state: 'acquired' } : { state: 'held' }
      },
      pollMs: 1,
      timeoutMs: 1_000,
      delay: async () => {},
      processIsAlive: () => true
    })

    expect(result).toEqual({ state: 'acquired' })
    expect(attempts).toBe(2)
    expect(existsSync(reqPath)).toBe(false)
  })
})
