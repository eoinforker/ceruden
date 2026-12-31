import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DeviceStore } from '../../../device-store/device-store-contract'
import { DEVICE_STORE_MAX_VALUE_LENGTH } from '../../../device-store/device-store-value-codec'
import {
  publishPageDeviceStore,
  type PageDeviceStore
} from '../../../mobile-web-shell/bridge/page-storage/page-device-store'
import { createInMemoryAsyncStorage } from '../../../test-support/in-memory-async-storage'
import { createDefaultTriageStorage, createDeviceStoreTriageAdapter } from '../device-store-adapter'

const asyncMem = vi.hoisted(() => new Map<string, string>())
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: (key: string) => Promise.resolve(asyncMem.get(key) ?? null),
    setItem: (key: string, value: string) => {
      asyncMem.set(key, value)
      return Promise.resolve()
    }
  }
}))

function makeMemoryDeviceStore(refusal?: 'too-large' | 'over-cap' | 'unavailable') {
  const rows = new Map<string, string>()
  const slot = (hostId: string, table: string, key: string) => `${hostId}\0${table}\0${key}`
  const store: Pick<DeviceStore, 'read' | 'write'> = {
    read: async (hostId, table, keys) =>
      refusal === 'unavailable'
        ? { status: 'unavailable' }
        : { status: 'ok', values: keys.map((key) => rows.get(slot(hostId, table, key)) ?? null) },
    write: async (hostId, table, ops) => {
      if (refusal) {
        return { written: false, refusal }
      }
      for (const op of ops) {
        const k = slot(hostId, table, op.key)
        if (op.value === null) {
          rows.delete(k)
        } else {
          rows.set(k, op.value)
        }
      }
      return { written: true }
    }
  }
  return { store, rows, slot }
}

afterEach(() => {
  publishPageDeviceStore(null)
  asyncMem.clear()
})

describe('createDeviceStoreTriageAdapter', () => {
  it('round-trips JSON strings as base64 gzip values through DeviceStore', async () => {
    const { store, rows, slot } = makeMemoryDeviceStore()
    const adapter = createDeviceStoreTriageAdapter({ store, hostId: 'host-1', table: 'draft' })
    const payload = JSON.stringify({ version: 1, entries: [{ threadId: 't-1', state: 'settled' }] })

    await adapter.setItem('ceruden:threadTriageState:v1', payload)
    const wire = rows.get(slot('host-1', 'draft', 'ceruden:threadTriageState:v1'))
    expect(typeof wire).toBe('string')
    expect(wire).not.toContain('t-1')
    expect(wire).toMatch(/^[A-Za-z0-9+/]+=*$/)
    expect(await adapter.getItem('ceruden:threadTriageState:v1')).toBe(payload)
  })

  it('returns null on missing, corrupt, non-string, invalid-key, or unavailable reads', async () => {
    const { store, rows, slot } = makeMemoryDeviceStore()
    const adapter = createDeviceStoreTriageAdapter({ store, hostId: 'host-1' })

    expect(await adapter.getItem('missing')).toBeNull()
    expect(await adapter.getItem('')).toBeNull()
    expect(await adapter.getItem('k'.repeat(513))).toBeNull()

    rows.set(slot('host-1', 'draft', 'corrupt'), 'not-valid-gzip-base64!!!')
    expect(await adapter.getItem('corrupt')).toBeNull()

    const unavailable = createDeviceStoreTriageAdapter({
      store: makeMemoryDeviceStore('unavailable').store,
      hostId: 'host-1'
    })
    expect(await unavailable.getItem('any')).toBeNull()
  })

  it('throws on invalid keys, oversized payloads, and store refusals', async () => {
    const adapter = createDeviceStoreTriageAdapter({
      store: makeMemoryDeviceStore().store,
      hostId: 'host-1'
    })
    await expect(adapter.setItem('', 'ok')).rejects.toThrow(RangeError)
    await expect(adapter.setItem('k'.repeat(513), 'ok')).rejects.toThrow(RangeError)

    const refused = createDeviceStoreTriageAdapter({
      store: makeMemoryDeviceStore('over-cap').store,
      hostId: 'host-1'
    })
    await expect(refused.setItem('k', 'v')).rejects.toThrow('over-cap')

    // Build incompressible pseudo-random ASCII well above DEVICE_STORE_MAX_VALUE_LENGTH.
    let state = 1
    const chars: string[] = []
    for (let i = 0; i < DEVICE_STORE_MAX_VALUE_LENGTH + 40_000; i += 1) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0
      chars.push(String.fromCharCode(33 + (state % 90)))
    }
    await expect(adapter.setItem('huge', chars.join(''))).rejects.toThrow(RangeError)
  })

  it('uses PageDeviceStore when available and falls back to AsyncStorage otherwise', async () => {
    const storage = createDefaultTriageStorage('draft')
    await storage.setItem('k1', 'plain-fallback')
    expect(asyncMem.get('k1')).toBe('plain-fallback')
    expect(await storage.getItem('k1')).toBe('plain-fallback')

    const pageMem = createInMemoryAsyncStorage()
    const pageStore: PageDeviceStore = {
      available: () => true,
      read: async (table, keys) => ({
        status: 'ok',
        values: await Promise.all(keys.map((key) => pageMem.getItem(`${table}:${key}`)))
      }),
      write: async (table, ops) => {
        for (const op of ops) {
          if (op.value !== null) {
            await pageMem.setItem(`${table}:${op.key}`, op.value)
          }
        }
        return { written: true }
      }
    }
    publishPageDeviceStore(pageStore)
    await storage.setItem('k2', '{"ok":true}')
    expect(asyncMem.has('k2')).toBe(false)
    expect(await pageMem.getItem('draft:k2')).toMatch(/^[A-Za-z0-9+/]+=*$/)
    expect(await storage.getItem('k2')).toBe('{"ok":true}')
  })
})
