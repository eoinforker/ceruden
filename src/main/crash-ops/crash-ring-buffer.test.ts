import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildCrashEnvelope } from './crash-envelope'
import {
  CRASH_RING_BUFFER_MAX_FILES,
  getLatestCrashEnvelope,
  listCrashEnvelopes,
  writeCrashEnvelope
} from './crash-ring-buffer'

const tempDirs: string[] = []

async function createTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ceruden-crash-ring-'))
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

describe('crash-ring-buffer', () => {
  it('returns empty without creating crash-reports/ when no crashes exist', async () => {
    const root = await createTempDir()
    const missingDir = path.join(root, 'crash-reports')

    await expect(listCrashEnvelopes({ dir: missingDir })).resolves.toEqual([])
    await expect(getLatestCrashEnvelope({ dir: missingDir })).resolves.toBeNull()
    await expect(fs.access(missingDir)).rejects.toThrow()
  })

  it('enforces the 20-file ring buffer cap and retains the newest envelopes', async () => {
    const dir = path.join(await createTempDir(), 'crash-reports')
    const baseMs = 1_735_520_000_000

    for (let index = 0; index < 25; index += 1) {
      const timestampMs = baseMs + index * 1_000
      const envelope = buildCrashEnvelope({
        role: index % 2 === 0 ? 'fast-window-engine' : 'electron-main',
        kind: 'uncaughtException',
        error: new Error(`crash #${index}`),
        appVersion: '1.4.225',
        timestampMs,
        uptimeSec: index + 1,
        id: `ring-${String(index).padStart(2, '0')}`
      })
      await writeCrashEnvelope(envelope, { dir, timestampMs })
    }

    const entries = await fs.readdir(dir)
    const jsonFiles = entries.filter((name) => name.endsWith('.json'))
    expect(jsonFiles).toHaveLength(CRASH_RING_BUFFER_MAX_FILES)

    const listed = await listCrashEnvelopes({ dir })
    expect(listed).toHaveLength(CRASH_RING_BUFFER_MAX_FILES)
    expect(listed[0]?.id).toBe('ring-24')
    expect(listed[19]?.id).toBe('ring-05')

    const latest = await getLatestCrashEnvelope({ dir })
    expect(latest?.id).toBe('ring-24')
    expect(latest?.errorMessage).toBe('crash #24')
  })

  it('parses Rust chat-window panic envelopes from the same crash-reports directory', async () => {
    const dir = path.join(await createTempDir(), 'crash-reports')
    await fs.mkdir(dir, { recursive: true })
    const rustEnvelope = {
      schemaVersion: 1,
      id: 'cw-001735520099000-4242',
      timestamp: '2026-12-30T00:00:00.000Z',
      appVersion: '1.4.225',
      os: 'macos',
      osRelease: '',
      arch: 'aarch64',
      role: 'chat-window',
      kind: 'panic',
      errorName: 'Panic',
      errorCode: null,
      errorMessage: 'index out of bounds',
      stackFrames: ['<app>/native/chat-window/src/state.rs:99:5'],
      uptimeSec: 15
    }
    await fs.writeFile(
      path.join(dir, 'crash-001735520099000-chat-window-4242.json'),
      JSON.stringify(rustEnvelope),
      'utf8'
    )

    const latest = await getLatestCrashEnvelope({ dir })
    expect(latest).not.toBeNull()
    expect(latest?.role).toBe('chat-window')
    expect(latest?.kind).toBe('panic')
    expect(latest?.errorMessage).toBe('index out of bounds')
  })
})
