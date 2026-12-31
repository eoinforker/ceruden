import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildCrashEnvelope } from './crash-envelope'
import { writeCrashEnvelope } from './crash-ring-buffer'
import {
  flushOptInCrashEnvelopes,
  resolveCrashUploadUrl,
  uploadCrashEnvelope
} from './crash-uploader'

const tempDirs: string[] = []

async function createTempDir(): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ceruden-crash-upload-'))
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

describe('crash-uploader', () => {
  it('stays strictly off by default and never calls fetch without opt-in or explicit action', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const envelope = buildCrashEnvelope({
      role: 'electron-main',
      kind: 'uncaughtException',
      error: new Error('boom'),
      appVersion: '1.4.225',
      timestampMs: 1_735_520_000_000,
      uptimeSec: 5,
      id: 'upload-1'
    })

    const result = await uploadCrashEnvelope(envelope, {
      optedIn: false,
      env: { CERUDEN_CRASH_UPLOAD_URL: 'https://crashes.ceruden.com/v1/ingest' },
      fetchImpl: fetchMock
    })

    expect(result).toEqual({ ok: false, status: null, reason: 'disabled' })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('blocks automatic opt-in upload when DO_NOT_TRACK or CI is set', async () => {
    const fetchMock = vi.fn<typeof fetch>()
    const envelope = buildCrashEnvelope({
      role: 'fast-window-engine',
      kind: 'unhandledRejection',
      error: new Error('rejected'),
      appVersion: '1.4.225',
      timestampMs: 1_735_520_000_000,
      uptimeSec: 9,
      id: 'upload-2'
    })

    const result = await uploadCrashEnvelope(envelope, {
      optedIn: true,
      env: {
        CERUDEN_CRASH_UPLOAD_URL: 'https://crashes.ceruden.com/v1/ingest',
        DO_NOT_TRACK: '1'
      },
      fetchImpl: fetchMock
    })

    expect(result.ok).toBe(false)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('uploads scrubbed envelopes via built-in fetch when opted in and deduplicates flushed IDs', async () => {
    const dir = path.join(await createTempDir(), 'crash-reports')
    const uploadedBodies: string[] = []
    const fetchMock = vi.fn<typeof fetch>(async (_input, init) => {
      if (typeof init?.body === 'string') {
        uploadedBodies.push(init.body)
      }
      return new Response(null, { status: 202 })
    })

    const envelope = buildCrashEnvelope({
      role: 'electron-main',
      kind: 'uncaughtException',
      error: new Error('failed with sk-live-superSecretUploadKey1234567890'),
      appVersion: '1.4.225',
      timestampMs: 1_735_520_000_000,
      uptimeSec: 33,
      id: 'upload-3'
    })
    await writeCrashEnvelope(envelope, { dir, timestampMs: 1_735_520_000_000 })

    const env: NodeJS.ProcessEnv = {
      CERUDEN_CRASH_UPLOAD_URL: 'https://crashes.ceruden.com/v1/ingest'
    }

    const first = await flushOptInCrashEnvelopes({ optedIn: true, dir, env, fetchImpl: fetchMock })
    expect(first).toEqual({ attempted: 1, uploaded: 1 })
    expect(uploadedBodies).toHaveLength(1)
    expect(uploadedBodies[0]).not.toContain('sk-live-superSecretUploadKey1234567890')

    const second = await flushOptInCrashEnvelopes({ optedIn: true, dir, env, fetchImpl: fetchMock })
    expect(second).toEqual({ attempted: 0, uploaded: 0 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('validates upload URL schemes safely', () => {
    expect(
      resolveCrashUploadUrl({ CERUDEN_CRASH_UPLOAD_URL: 'https://crashes.ceruden.com/ingest' })
    ).toBe('https://crashes.ceruden.com/ingest')
    expect(
      resolveCrashUploadUrl({ CERUDEN_CRASH_UPLOAD_URL: 'http://127.0.0.1:8787/ingest' })
    ).toBe('http://127.0.0.1:8787/ingest')
    expect(
      resolveCrashUploadUrl({ CERUDEN_CRASH_UPLOAD_URL: 'http://evil.example.com/ingest' })
    ).toBeNull()
    expect(resolveCrashUploadUrl({})).toBeNull()
  })
})
