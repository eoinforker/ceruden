import { describe, expect, it } from 'vitest'
import { createInMemoryAsyncStorage } from '../../../test-support/in-memory-async-storage'
import {
  DEFAULT_LAPTOP_UPTIME_KEY,
  DEFAULT_MAX_UNDO,
  DEFAULT_TRIAGE_OUTBOX_KEY,
  DEFAULT_TRIAGE_STATE_KEY,
  createLaptopUptimeTracker,
  createThreadTriageStore,
  resolveSnoozeUntil,
  shouldWakeEarly,
  type TriageOutboxOp,
  type TriageStorageAdapter
} from '../index'

const HOUR_MS = 60 * 60_000

describe('resolveSnoozeUntil', () => {
  it('computes 1h, 3h, and validated custom timestamps', () => {
    const now = Date.UTC(2026, 2, 7, 15, 30)
    expect(resolveSnoozeUntil('1h', now)).toBe(now + HOUR_MS)
    expect(resolveSnoozeUntil('3h', now)).toBe(now + 3 * HOUR_MS)
    expect(resolveSnoozeUntil('custom', now, now + 45_000)).toBe(now + 45_000)
    expect(() => resolveSnoozeUntil('custom', now)).toThrow(RangeError)
    expect(() => resolveSnoozeUntil('custom', now, now)).toThrow(RangeError)
    expect(() => resolveSnoozeUntil('custom', now, Number.NaN)).toThrow(RangeError)
  })

  it('computes tomorrow-morning and next-week at 09:00 across offsets, DST, and weekdays', () => {
    // 2026-03-07 20:00 PST (UTC-8) -> 2026-03-08 04:00Z; DST springs forward to PDT (UTC-7) at 02:00.
    const beforeDst = Date.UTC(2026, 2, 8, 4, 0)
    expect(
      resolveSnoozeUntil('tomorrow-morning', beforeDst, undefined, {
        timeZone: 'America/Los_Angeles'
      })
    ).toBe(Date.UTC(2026, 2, 8, 16, 0))

    // Fixed UTC+09:00 offset: 2026-05-01 (Fri) 23:30+09 -> 2026-05-02 09:00+09 = 00:00Z.
    const tokyoFri = Date.UTC(2026, 4, 1, 14, 30)
    expect(
      resolveSnoozeUntil('tomorrow-morning', tokyoFri, undefined, { utcOffsetMinutes: 540 })
    ).toBe(Date.UTC(2026, 4, 2, 0, 0))

    // Next Monday 09:00 UTC from Friday (+3d), Sunday (+1d), and Monday (+7d).
    const utc = { timeZone: 'UTC' }
    expect(resolveSnoozeUntil('next-week', Date.UTC(2026, 4, 1, 10, 0), undefined, utc)).toBe(
      Date.UTC(2026, 4, 4, 9, 0)
    )
    expect(resolveSnoozeUntil('next-week', Date.UTC(2026, 4, 3, 18, 0), undefined, utc)).toBe(
      Date.UTC(2026, 4, 4, 9, 0)
    )
    expect(resolveSnoozeUntil('next-week', Date.UTC(2026, 4, 4, 8, 0), undefined, utc)).toBe(
      Date.UTC(2026, 4, 11, 9, 0)
    )

    const localNow = Date.UTC(2026, 4, 5, 12, 0)
    const d = new Date(localNow)
    expect(resolveSnoozeUntil('tomorrow-morning', localNow)).toBe(
      new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 9, 0, 0, 0).getTime()
    )
  })
})

describe('createThreadTriageStore', () => {
  it('transitions settle, snooze, unsnooze, restore, and snooze expiry', () => {
    const store = createThreadTriageStore()
    const t0 = 1_700_000_000_000
    expect(store.settle('a', t0)).toEqual({ threadId: 'a', state: 'settled', updatedAt: t0 })
    expect(store.restore('a', t0 + 10).state).toBe('active')

    const snoozed = store.snooze('a', '1h', t0 + 20)
    expect(snoozed.snoozedUntil).toBe(t0 + 20 + HOUR_MS)
    expect(store.getState('a', t0 + 20 + HOUR_MS - 1)).toBe('snoozed')
    expect(store.getState('a', t0 + 20 + HOUR_MS)).toBe('active')
    expect(store.unsnooze('a', t0 + 30).state).toBe('active')
  })

  it('wakes only snoozed threads early on pendingApproval or hasError', () => {
    const store = createThreadTriageStore()
    const snoozed = store.snooze('s', '1h', 1_000)
    const settled = store.settle('d', 1_000)
    const active = store.restore('a', 1_000)

    expect(shouldWakeEarly(snoozed, {})).toBe(false)
    expect(shouldWakeEarly(snoozed, { pendingApproval: true })).toBe(true)
    expect(shouldWakeEarly(snoozed, { hasError: true })).toBe(true)
    expect(shouldWakeEarly(settled, { pendingApproval: true, hasError: true })).toBe(false)
    expect(shouldWakeEarly(active, { pendingApproval: true, hasError: true })).toBe(false)
    expect(shouldWakeEarly(null, { pendingApproval: true })).toBe(false)
    expect(store.getState('s', 1_500, { pendingApproval: true })).toBe('active')
    expect(store.getState('s', 1_500, { hasError: false })).toBe('snoozed')
  })

  it('supports bounded undo returning previous state and enqueueing compensating ops', () => {
    const store = createThreadTriageStore()
    expect(store.undo(100)).toBeNull()

    const first = store.snooze('t1', '1h', 100)
    store.settle('t1', 200)
    expect(store.undo(300)).toEqual({
      threadId: 't1',
      state: 'snoozed',
      snoozedUntil: first.snoozedUntil,
      updatedAt: 300
    })
    expect(store.getOutbox().map((op) => [op.threadId, op.action, op.timestamp])).toEqual([
      ['t1', 'snooze', 300]
    ])

    expect(store.undo(400)).toEqual({ threadId: 't1', state: 'active', updatedAt: 400 })
    expect(store.getOutbox().map((op) => op.action)).toEqual(['unsnooze'])
    expect(store.undo(500)).toBeNull()

    store.settle('t2', 600)
    expect(store.undo(700)?.state).toBe('active')
    expect(store.getOutbox().at(-1)?.action).toBe('restore')

    const capped = createThreadTriageStore()
    for (let i = 0; i < DEFAULT_MAX_UNDO + 5; i += 1) {
      capped.settle(`thread-${i}`, 1_000 + i)
    }
    expect(capped.getUndoStack()).toHaveLength(DEFAULT_MAX_UNDO)
    let undone = 0
    while (capped.undo(2_000 + undone) !== null) {
      undone += 1
    }
    expect(undone).toBe(DEFAULT_MAX_UNDO)
    expect(capped.getState('thread-0')).toBe('settled')
    expect(capped.getState('thread-5')).toBe('active')
  })

  it('coalesces outbox ops in timestamp order, handles partial drain failure, and keeps mid-flight edits', async () => {
    const storage = createInMemoryAsyncStorage()
    const store = createThreadTriageStore({ storage })
    store.settle('t1', 100)
    store.snooze('t2', '1h', 150)
    store.restore('t1', 200)
    store.settle('t3', 200)
    expect(store.getOutbox().map((op) => [op.threadId, op.action, op.timestamp])).toEqual([
      ['t2', 'snooze', 150],
      ['t1', 'restore', 200],
      ['t3', 'settle', 200]
    ])
    await store.persist()

    const sent: string[] = []
    const firstDrain = await store.drain(async (op: TriageOutboxOp) => {
      sent.push(op.threadId)
      if (op.threadId === 't1') {
        throw new Error('offline')
      }
      if (op.threadId === 't2') {
        // Newer mutation queued while t2's snooze is in flight must survive its ack.
        store.settle('t2', 250)
      }
    })
    expect(sent).toEqual(['t2', 't1'])
    expect(firstDrain.acknowledged.map((op) => op.threadId)).toEqual(['t2'])
    expect(firstDrain.remaining.map((op) => [op.threadId, op.action])).toEqual([
      ['t1', 'restore'],
      ['t3', 'settle'],
      ['t2', 'settle']
    ])
    expect(firstDrain.error).toBeInstanceOf(Error)

    // Persisted outbox matches remaining ops across restarts.
    const reloaded = createThreadTriageStore({ storage })
    await reloaded.hydrate()
    expect(reloaded.getOutbox().map((op) => [op.threadId, op.action])).toEqual([
      ['t1', 'restore'],
      ['t3', 'settle'],
      ['t2', 'settle']
    ])
    const retry = await reloaded.drain(async () => {})
    expect(retry.error).toBeUndefined()
    expect(retry.acknowledged).toHaveLength(3)
    expect(retry.remaining).toEqual([])
  })

  it('survives state cache clear via separate outbox key and ignores corrupt JSON', async () => {
    const storage = createInMemoryAsyncStorage()
    const store = createThreadTriageStore({
      storage,
      stateKey: 'cache:triage',
      outboxKey: 'durable:triageOutbox'
    })
    store.settle('t1', 500)
    store.snooze('t2', '3h', 600)
    await store.persist()
    await storage.removeItem('cache:triage')

    const fresh = createThreadTriageStore({
      storage,
      stateKey: 'cache:triage',
      outboxKey: 'durable:triageOutbox'
    })
    await fresh.hydrate()
    expect(fresh.getOutbox().map((op) => op.threadId)).toEqual(['t1', 't2'])
    expect(fresh.getState('t1')).toBe('settled')
    expect(fresh.getState('t2', 650)).toBe('snoozed')

    await storage.setItem(DEFAULT_TRIAGE_STATE_KEY, '{broken json')
    await storage.setItem(
      DEFAULT_TRIAGE_OUTBOX_KEY,
      JSON.stringify({
        version: 1,
        ops: [
          { id: 'ok:10:4', threadId: 'ok', action: 'settle', timestamp: 10 },
          { id: 'bad:1', threadId: 'bad', action: 'snooze', timestamp: 10 },
          { id: 'bad:2', threadId: '', action: 'restore', timestamp: 10 },
          null
        ]
      })
    )
    const resilient = createThreadTriageStore({ storage })
    await expect(resilient.hydrate()).resolves.toBeUndefined()
    expect(resilient.getOutbox().map((op) => op.threadId)).toEqual(['ok'])
    expect(resilient.getState('ok')).toBe('settled')
    // Equal timestamps favor the later call; hydrating an older persisted op keeps the newer one.
    resilient.settle('ok', 15)
    resilient.snooze('ok', '1h', 15)
    await resilient.hydrate()
    expect(resilient.getOutbox().map((op) => [op.action, op.timestamp])).toEqual([['snooze', 15]])
    resilient.settle('__proto__', 20)
    expect(Reflect.get(Object.prototype, 'state')).toBeUndefined()
    expect(resilient.getState('__proto__')).toBe('settled')

    // Throwing storage reads/writes never throw or wedge subsequent persists, and drain deduplicates.
    let failWrite = true
    const writes: string[] = []
    const flaky = createThreadTriageStore({
      storage: {
        getItem: async () => {
          throw new Error('read-fail')
        },
        setItem: async (key) => {
          if (failWrite) {
            throw new Error('write-fail')
          }
          writes.push(key)
        }
      }
    })
    await expect(flaky.hydrate()).resolves.toBeUndefined()
    flaky.settle('x', 1)
    await expect(flaky.persist()).resolves.toBeUndefined()
    failWrite = false
    await flaky.persist()
    expect(writes).toEqual([DEFAULT_TRIAGE_OUTBOX_KEY, DEFAULT_TRIAGE_STATE_KEY])
    let calls = 0
    const [d1, d2] = await Promise.all([
      flaky.drain(async () => {
        calls += 1
      }),
      flaky.drain(async () => {
        calls += 1
      })
    ])
    expect(calls).toBe(1)
    expect(d1.acknowledged).toEqual(d2.acknowledged)
  })
})

describe('createLaptopUptimeTracker', () => {
  it('requires 24 observed hours, classifies <22h/day, and suppresses only when another host is live', () => {
    const tracker = createLaptopUptimeTracker()
    const base = 1_700_000_000_000
    for (let h = 0; h < 23; h += 1) {
      tracker.recordHeartbeat('laptop', false, base + h * HOUR_MS)
    }
    const at23 = base + 22 * HOUR_MS
    expect(tracker.isOftenOffline('laptop', at23)).toBe(false)
    expect(tracker.shouldSuppressOfflineAlert('laptop', { otherHostOnline: true, now: at23 })).toBe(
      false
    )

    // Duplicate samples in the same hour do not inflate observedHours.
    tracker.recordHeartbeat('laptop', false, at23 + 1_000)
    expect(tracker.getHostUptime('laptop', at23).observedHours).toBe(23)

    // 24th hour observed -> 0/24 online -> oftenOffline.
    const at24 = base + 23 * HOUR_MS
    tracker.recordHeartbeat('laptop', false, at24)
    expect(tracker.isOftenOffline('laptop', at24)).toBe(true)
    expect(tracker.shouldSuppressOfflineAlert('laptop', { otherHostOnline: true, now: at24 })).toBe(
      true
    )
    expect(
      tracker.shouldSuppressOfflineAlert('laptop', { otherHostOnline: false, now: at24 })
    ).toBe(false)

    // Boundary: 22/24 online is always-on; 21/24 is often-offline.
    for (let h = 0; h < 24; h += 1) {
      tracker.recordHeartbeat('desktop', h < 22, base + h * HOUR_MS)
      tracker.recordHeartbeat('sleepy', h < 21, base + h * HOUR_MS)
    }
    expect(tracker.isOftenOffline('desktop', at24)).toBe(false)
    expect(
      tracker.shouldSuppressOfflineAlert('desktop', { otherHostOnline: true, now: at24 })
    ).toBe(false)
    expect(tracker.isOftenOffline('sleepy', at24)).toBe(true)
  })

  it('evicts heartbeats outside the rolling 14-day window and survives corrupt storage', async () => {
    const storage = createInMemoryAsyncStorage()
    const tracker = createLaptopUptimeTracker({ storage })
    const base = 0
    for (let h = 0; h < 168; h += 1) {
      tracker.recordHeartbeat('macbook', false, base + h * HOUR_MS)
    }
    for (let h = 168; h < 336; h += 1) {
      tracker.recordHeartbeat('macbook', true, base + h * HOUR_MS)
    }
    expect(tracker.isOftenOffline('macbook', 335 * HOUR_MS)).toBe(true)

    // 7 more always-on days push the initial 7 offline days past the 14-day rolling window.
    for (let h = 336; h < 504; h += 1) {
      tracker.recordHeartbeat('macbook', true, base + h * HOUR_MS)
    }
    expect(tracker.isOftenOffline('macbook', 503 * HOUR_MS)).toBe(false)
    expect(tracker.getHostUptime('macbook', 503 * HOUR_MS).observedHours).toBe(336)

    await tracker.persist()
    const restored = createLaptopUptimeTracker({ storage })
    await restored.hydrate()
    expect(restored.getHostUptime('macbook', 503 * HOUR_MS).onlineHours).toBe(336)

    const corrupt = createInMemoryAsyncStorage()
    await corrupt.setItem('k', 'not-json')
    const safe = createLaptopUptimeTracker({ storage: corrupt, storageKey: 'k' })
    await expect(safe.hydrate()).resolves.toBeUndefined()
  })
})

function createDeferred<T = void>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  const promise = new Promise<T>((res) => {
    resolve = res
  })
  return { promise, resolve }
}

describe('triage regressions', () => {
  it('enforces Date bounds, utcOffsetMinutes range, pre-100 years, and dateline skips', () => {
    const dateMax = 8_640_000_000_000_000
    const now = Date.UTC(2026, 5, 10, 12, 0)
    expect(() => resolveSnoozeUntil('1h', dateMax + 1)).toThrow(RangeError)
    expect(() => resolveSnoozeUntil('1h', -dateMax - 1)).toThrow(RangeError)
    expect(() => resolveSnoozeUntil('1h', dateMax)).toThrow(RangeError)
    expect(() => resolveSnoozeUntil('custom', now, Number.MAX_SAFE_INTEGER)).toThrow(RangeError)
    expect(() => resolveSnoozeUntil('tomorrow-morning', dateMax)).toThrow(RangeError)
    expect(() =>
      resolveSnoozeUntil('tomorrow-morning', dateMax, undefined, { utcOffsetMinutes: 0 })
    ).toThrow(RangeError)
    expect(() =>
      resolveSnoozeUntil('tomorrow-morning', dateMax, undefined, { timeZone: 'UTC' })
    ).toThrow(RangeError)
    expect(() =>
      resolveSnoozeUntil('tomorrow-morning', now, undefined, { utcOffsetMinutes: 841 })
    ).toThrow(RangeError)
    expect(() =>
      resolveSnoozeUntil('tomorrow-morning', now, undefined, { utcOffsetMinutes: -841 })
    ).toThrow(RangeError)
    expect(() =>
      resolveSnoozeUntil('tomorrow-morning', now, undefined, { utcOffsetMinutes: 1e12 })
    ).toThrow(RangeError)
    expect(
      resolveSnoozeUntil('tomorrow-morning', now, undefined, { utcOffsetMinutes: 840 })
    ).toBeGreaterThan(now)
    expect(
      resolveSnoozeUntil('tomorrow-morning', now, undefined, { utcOffsetMinutes: -840 })
    ).toBeGreaterThan(now)

    const y50 = new Date(0)
    y50.setUTCFullYear(50, 5, 1)
    y50.setUTCHours(12, 0, 0, 0)
    const exp50 = new Date(0)
    exp50.setUTCFullYear(50, 5, 2)
    exp50.setUTCHours(9, 0, 0, 0)
    expect(
      resolveSnoozeUntil('tomorrow-morning', y50.getTime(), undefined, { timeZone: 'UTC' })
    ).toBe(exp50.getTime())

    // Pacific/Apia skipped 2011-12-30; both 20:00-10 and 01:00-10 on 2011-12-29 land on 2011-12-31 09:00+14.
    const apiaNow = Date.UTC(2011, 11, 30, 6, 0)
    expect(
      resolveSnoozeUntil('tomorrow-morning', apiaNow, undefined, { timeZone: 'Pacific/Apia' })
    ).toBe(Date.UTC(2011, 11, 30, 19, 0))
    expect(
      resolveSnoozeUntil('tomorrow-morning', Date.UTC(2011, 11, 29, 11, 0), undefined, {
        timeZone: 'Pacific/Apia'
      })
    ).toBe(Date.UTC(2011, 11, 30, 19, 0))
    // Pacific/Kiritimati skipped 1994-12-31; 1994-12-30 01:00-10 lands on 1995-01-01 09:00+14.
    expect(
      resolveSnoozeUntil('tomorrow-morning', Date.UTC(1994, 11, 30, 11, 0), undefined, {
        timeZone: 'Pacific/Kiritimati'
      })
    ).toBe(Date.UTC(1994, 11, 31, 19, 0))
    // Europe/London spring-forward/fall-back and Australia/Lord_Howe 30-minute DST transitions.
    expect(
      resolveSnoozeUntil('tomorrow-morning', Date.UTC(2026, 2, 28, 23, 59), undefined, {
        timeZone: 'Europe/London'
      })
    ).toBe(Date.UTC(2026, 2, 29, 8, 0))
    expect(
      resolveSnoozeUntil('tomorrow-morning', Date.UTC(2026, 9, 24, 22, 59), undefined, {
        timeZone: 'Europe/London'
      })
    ).toBe(Date.UTC(2026, 9, 25, 9, 0))
    expect(
      resolveSnoozeUntil('tomorrow-morning', Date.UTC(2026, 3, 4, 11, 0), undefined, {
        timeZone: 'Australia/Lord_Howe'
      })
    ).toBe(Date.UTC(2026, 3, 4, 22, 30))
  })

  it('persists outbox before state cache and isolates failures', async () => {
    const durable = createInMemoryAsyncStorage()
    const failingCache: TriageStorageAdapter = {
      getItem: async () => null,
      setItem: async () => {
        throw new Error('cache-full')
      }
    }
    const store = createThreadTriageStore({ storage: failingCache, outboxStorage: durable })
    store.settle('important', 100)
    await store.persist()
    const reloaded = createThreadTriageStore({ storage: failingCache, outboxStorage: durable })
    await reloaded.hydrate()
    expect(reloaded.getOutbox().map((op) => op.threadId)).toEqual(['important'])

    const cache = createInMemoryAsyncStorage()
    const failingOutbox: TriageStorageAdapter = {
      getItem: async () => null,
      setItem: async () => {
        throw new Error('outbox-fail')
      }
    }
    const isolated = createThreadTriageStore({ storage: cache, outboxStorage: failingOutbox })
    isolated.settle('cached', 200)
    await isolated.persist()
    expect(await cache.getItem(DEFAULT_TRIAGE_STATE_KEY)).not.toBeNull()
  })

  it('serializes hydrate with drain/writes, stays single-flight, and never resurrects acked ops', async () => {
    const mem = createInMemoryAsyncStorage()
    const seed = createThreadTriageStore({ storage: mem })
    seed.settle('t1', 100)
    await seed.persist()

    const gate = createDeferred()
    let delayRead = false
    let outboxReads = 0
    const storage: TriageStorageAdapter = {
      getItem: async (key) => {
        if (key === DEFAULT_TRIAGE_OUTBOX_KEY) {
          outboxReads += 1
          const value = await mem.getItem(key)
          if (delayRead) {
            await gate.promise
          }
          return value
        }
        return mem.getItem(key)
      },
      setItem: (key, value) => mem.setItem(key, value)
    }
    const store = createThreadTriageStore({ storage })
    await store.hydrate()
    delayRead = true
    const h1 = store.hydrate()
    const h2 = store.hydrate()
    expect(h1).toBe(h2)
    await Promise.resolve()
    const drained = await store.drain(async () => {})
    expect(drained.remaining).toEqual([])
    gate.resolve()
    await h1
    expect(outboxReads).toBe(2)
    expect(store.getOutbox()).toEqual([])

    // Same-ms superseded-then-acked op is also not resurrected by a late hydrate.
    delayRead = false
    await mem.setItem(
      DEFAULT_TRIAGE_OUTBOX_KEY,
      JSON.stringify({
        version: 1,
        ops: [{ id: 'old:t2:300:1', threadId: 't2', action: 'settle', timestamp: 300 }]
      })
    )
    const store2 = createThreadTriageStore({ storage })
    await store2.hydrate()
    store2.restore('t2', 300)
    await store2.drain(async () => {})
    await mem.setItem(
      DEFAULT_TRIAGE_OUTBOX_KEY,
      JSON.stringify({
        version: 1,
        ops: [{ id: 'old:t2:300:1', threadId: 't2', action: 'settle', timestamp: 300 }]
      })
    )
    await store2.hydrate()
    expect(store2.getOutbox()).toEqual([])

    // Hydrate also waits for an already in-flight drain to finish before reading storage.
    const drainGate = createDeferred()
    let readsDuringDrain = 0
    let drainFinished = false
    const store3 = createThreadTriageStore({
      storage: {
        getItem: async (key) => {
          if (!drainFinished) {
            readsDuringDrain += 1
          }
          return mem.getItem(key)
        },
        setItem: (key, value) => mem.setItem(key, value)
      }
    })
    store3.settle('t3', 400)
    const activeDrain = store3.drain(async () => {
      await drainGate.promise
    })
    const waitingHydrate = store3.hydrate()
    await Promise.resolve()
    expect(readsDuringDrain).toBe(0)
    drainFinished = true
    drainGate.resolve()
    await Promise.all([activeDrain, waitingHydrate])
    expect(store3.getOutbox()).toEqual([])
  })

  it('skips ops superseded mid-flight and drops stale hydrated outbox ops', async () => {
    const store = createThreadTriageStore()
    store.settle('t1', 100)
    store.settle('t2', 200)
    store.settle('t3', 300)
    const sent: string[] = []
    const res = await store.drain(async (op) => {
      sent.push(`${op.threadId}:${op.action}`)
      if (op.threadId === 't1') {
        store.restore('t2', 400)
      }
      if (op.threadId === 't2' && op.action === 'settle') {
        throw new Error('stale')
      }
    })
    expect(sent).toEqual(['t1:settle', 't3:settle'])
    expect(res.error).toBeUndefined()
    expect(res.remaining.map((op) => `${op.threadId}:${op.action}`)).toEqual(['t2:restore'])

    const storage = createInMemoryAsyncStorage()
    await storage.setItem(
      DEFAULT_TRIAGE_STATE_KEY,
      JSON.stringify({
        version: 1,
        entries: [
          { threadId: 'stale', state: 'active', updatedAt: 500 },
          { threadId: 'same', state: 'settled', updatedAt: 500 }
        ]
      })
    )
    await storage.setItem(
      DEFAULT_TRIAGE_OUTBOX_KEY,
      JSON.stringify({
        version: 1,
        ops: [
          { id: 'stale:100:1', threadId: 'stale', action: 'settle', timestamp: 100 },
          { id: 'same:500:2', threadId: 'same', action: 'settle', timestamp: 500 }
        ]
      })
    )
    const hydrated = createThreadTriageStore({ storage })
    await hydrated.hydrate()
    expect(hydrated.getState('stale')).toBe('active')
    expect(hydrated.getOutbox().map((op) => op.threadId)).toEqual(['same'])
    await hydrated.drain(async () => {
      throw new Error('offline')
    })
    expect(
      JSON.parse((await storage.getItem(DEFAULT_TRIAGE_OUTBOX_KEY)) ?? '{}').ops.map(
        (op: TriageOutboxOp) => op.threadId
      )
    ).toEqual(['same'])
  })

  it('tracks dirty outbox and exposes persistError after drain ack write failure', async () => {
    const map = new Map<string, string>()
    let failMode: 'none' | 'error' | 'undefined' = 'none'
    const storage: TriageStorageAdapter = {
      getItem: async (key) => map.get(key) ?? null,
      setItem: async (key, value) => {
        if (key === DEFAULT_TRIAGE_OUTBOX_KEY && failMode === 'error') {
          throw new Error('disk-full')
        }
        if (key === DEFAULT_TRIAGE_OUTBOX_KEY && failMode === 'undefined') {
          throw undefined
        }
        map.set(key, value)
      }
    }
    const store = createThreadTriageStore({ storage })
    store.settle('t1', 100)
    await store.persist()
    failMode = 'error'
    const first = await store.drain(async () => {})
    expect(first.error).toBeUndefined()
    expect(first.persistError).toBeInstanceOf(Error)
    failMode = 'none'
    const second = await store.drain(async () => {})
    expect('persistError' in second).toBe(false)
    expect(JSON.parse(map.get(DEFAULT_TRIAGE_OUTBOX_KEY) ?? '{}').ops).toEqual([])

    store.settle('t2', 200)
    failMode = 'undefined'
    const third = await store.drain(async () => {})
    expect('persistError' in third).toBe(true)
    expect(third.persistError).toBeUndefined()
  })

  it('clamps backward clock skew, avoids opSeq collisions, validates inputs, handles expired undo, and merges options', async () => {
    const skewed = createThreadTriageStore({
      maxUndo: Number.NaN,
      timeOptions: { utcOffsetMinutes: 540 }
    })
    skewed.settle('t1', 10_000)
    const restored = skewed.restore('t1', 9_000)
    expect(restored.updatedAt).toBe(10_000)
    expect(skewed.getOutbox().map((op) => [op.action, op.timestamp])).toEqual([['restore', 10_000]])
    expect(skewed.getUndoStack()).toHaveLength(2)

    const now = Date.UTC(2026, 4, 1, 14, 30)
    expect(skewed.snooze('tz', 'tomorrow-morning', now, undefined, {}).snoozedUntil).toBe(
      Date.UTC(2026, 4, 2, 0, 0)
    )

    for (const badNow of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(() => skewed.settle('x', badNow)).toThrow(RangeError)
      expect(() => skewed.unsnooze('x', badNow)).toThrow(RangeError)
      expect(() => skewed.restore('x', badNow)).toThrow(RangeError)
      expect(() => skewed.undo(badNow)).toThrow(RangeError)
    }
    expect(() => createThreadTriageStore().undo(Number.NaN)).toThrow(RangeError)
    expect(() => skewed.settle('', 1)).toThrow(RangeError)
    expect(() => skewed.snooze('', '1h', 1)).toThrow(RangeError)
    expect(() => skewed.unsnooze('', 1)).toThrow(RangeError)
    expect(() => skewed.restore('', 1)).toThrow(RangeError)

    // Expired snooze undo restores as active with unsnooze.
    const expStore = createThreadTriageStore()
    const sn = expStore.snooze('s', '1h', 1_000)
    expStore.unsnooze('s', 2_000)
    expect(expStore.undo(sn.snoozedUntil ?? 0)).toEqual({
      threadId: 's',
      state: 'active',
      updatedAt: 3_601_000
    })
    expect(expStore.getOutbox().map((op) => op.action)).toEqual(['unsnooze'])

    // Unsafe and MAX_SAFE_INTEGER hydrated opSeq never collide on same-ms edits.
    const storage = createInMemoryAsyncStorage()
    await storage.setItem(
      DEFAULT_TRIAGE_OUTBOX_KEY,
      JSON.stringify({
        version: 1,
        ops: [
          { id: 't1:100:100000000000000000000', threadId: 't1', action: 'settle', timestamp: 100 },
          { id: 't2:100:9007199254740991', threadId: 't2', action: 'settle', timestamp: 100 },
          { id: 't3:100:9007199254740990', threadId: 't3', action: 'settle', timestamp: 100 }
        ]
      })
    )
    const seqStore = createThreadTriageStore({ storage })
    await seqStore.hydrate()
    seqStore.settle('t1', 200)
    const firstId = seqStore.getOutbox().find((op) => op.threadId === 't1')?.id
    seqStore.restore('t1', 200)
    const secondId = seqStore.getOutbox().find((op) => op.threadId === 't1')?.id
    expect(firstId?.endsWith(':9007199254740991')).toBe(true)
    expect(secondId?.endsWith(':1')).toBe(true)
    expect(secondId).not.toBe(firstId)
    seqStore.settle('t2', 300)
    const drained = await seqStore.drain(async (op) => {
      if (op.threadId === 't2') {
        seqStore.restore('t2', 300)
      }
    })
    expect(drained.remaining.map((op) => [op.threadId, op.action])).toEqual([['t2', 'restore']])
  })

  it('hardens laptop uptime against future/unsafe buckets, out-of-order samples, hydrate races, NaN options, and persist overlap', async () => {
    const base = 1_700_000_000_000
    const tracker = createLaptopUptimeTracker({
      minObservedHours: Number.NaN,
      thresholdHoursPerDay: Number.POSITIVE_INFINITY
    })
    for (let h = 0; h < 48; h += 1) {
      tracker.recordHeartbeat('h', false, base + h * HOUR_MS + 10_000)
    }
    // Single +30d spike on a fixed base does not wipe history or block subsequent real heartbeats.
    tracker.recordHeartbeat('h', true, base + (48 + 720) * HOUR_MS)
    for (let h = 48; h < 72; h += 1) {
      tracker.recordHeartbeat('h', false, base + h * HOUR_MS + 10_000)
    }
    expect(tracker.getHostUptime('h', base + 71 * HOUR_MS + 10_000).observedHours).toBe(72)
    expect(tracker.isOftenOffline('h', base + 71 * HOUR_MS + 10_000)).toBe(true)
    // Future upper bound in getHostUptime.
    expect(tracker.getHostUptime('h', base + 10 * HOUR_MS + 10_000).observedHours).toBe(11)
    // Bucket far ahead of current wall clock is ignored.
    // ast-grep-ignore: test-no-wall-clock -- recordHeartbeat caps future skew against the real Date.now() wall clock
    const farFuture = Date.now() + 30 * 24 * HOUR_MS
    tracker.recordHeartbeat('future', true, farFuture)
    expect(tracker.getHostUptime('future', farFuture).observedHours).toBe(0)
    // Out-of-order older heartbeat in same hour does not overwrite newer state.
    tracker.recordHeartbeat('h', true, base + 20_000)
    tracker.recordHeartbeat('h', false, base + 5_000)
    expect(tracker.getHostUptime('h', base + 20_000).onlineHours).toBe(1)

    // Hydrate rejects unsafe/malformed buckets, drops empty hosts, and preserves live buckets.
    const storage = createInMemoryAsyncStorage()
    await storage.setItem(
      DEFAULT_LAPTOP_UPTIME_KEY,
      JSON.stringify({
        version: 1,
        hosts: [
          {
            hostId: 'empty',
            samples: [
              [1e20, true],
              [1, true, 3]
            ]
          },
          { hostId: 'live', samples: [[100, false]] }
        ]
      })
    )
    const liveTracker = createLaptopUptimeTracker({ storage })
    liveTracker.recordHeartbeat('live', true, 100 * HOUR_MS + 5_000)
    await liveTracker.hydrate()
    expect(liveTracker.getHostUptime('live', 100 * HOUR_MS + 5_000).onlineHours).toBe(1)
    await liveTracker.persist()
    expect(
      JSON.parse((await storage.getItem(DEFAULT_LAPTOP_UPTIME_KEY)) ?? '{}').hosts.map(
        (entry: { hostId: string }) => entry.hostId
      )
    ).toEqual(['live'])
    for (let h = 0; h < 24; h += 1) {
      liveTracker.recordHeartbeat('empty', false, base + h * HOUR_MS)
    }
    expect(liveTracker.getHostUptime('empty', base + 23 * HOUR_MS).observedHours).toBe(24)

    const fullWindow = createLaptopUptimeTracker()
    for (let h = 0; h < 336; h += 1) {
      fullWindow.recordHeartbeat('full', false, h * HOUR_MS)
    }
    fullWindow.recordHeartbeat('full', true, 1_000 * HOUR_MS)
    fullWindow.recordHeartbeat('full', false, 336 * HOUR_MS)
    expect(fullWindow.getHostUptime('full', 336 * HOUR_MS).observedHours).toBe(336)

    // Overlapping persist calls serialize via writeTail so the newer snapshot wins.
    const mem = createInMemoryAsyncStorage()
    const gate = createDeferred()
    let writes = 0
    const slowStorage: TriageStorageAdapter = {
      getItem: (key) => mem.getItem(key),
      setItem: async (key, value) => {
        writes += 1
        if (writes === 1) {
          await gate.promise
        }
        await mem.setItem(key, value)
      }
    }
    const ordered = createLaptopUptimeTracker({ storage: slowStorage })
    ordered.recordHeartbeat('h', false, 0)
    const p1 = ordered.persist()
    ordered.recordHeartbeat('h', true, HOUR_MS)
    const p2 = ordered.persist()
    let p2Done = false
    void p2.then(() => {
      p2Done = true
    })
    await Promise.resolve()
    expect(p2Done).toBe(false)
    gate.resolve()
    await Promise.all([p1, p2])
    const reloaded = createLaptopUptimeTracker({ storage: mem })
    await reloaded.hydrate()
    expect(reloaded.getHostUptime('h', HOUR_MS).observedHours).toBe(2)
  })
})
