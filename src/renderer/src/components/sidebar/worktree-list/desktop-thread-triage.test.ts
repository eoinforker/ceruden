import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createDesktopThreadTriageStore,
  DESKTOP_TRIAGE_STORAGE_KEY,
  DESKTOP_TRIAGE_UNDO_WINDOW_MS,
  type DesktopTriageStorageLike
} from './desktop-thread-triage'

function createMemoryStorage(): DesktopTriageStorageLike & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value)
    },
    removeItem: (key) => {
      data.delete(key)
    }
  }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('desktop-thread-triage store', () => {
  it('settles, persists to perient.desktopTriage.v1, restores, and cleans storage when empty', () => {
    const storage = createMemoryStorage()
    let now = 10_000
    const store = createDesktopThreadTriageStore({ storage, now: () => now })

    expect(store.getSnapshot().settledIds.size).toBe(0)
    expect(store.settle('')).toBe(false)
    expect(store.settle('wt-1', 'feature/auth')).toBe(true)
    expect(store.settle('wt-1', 'feature/auth')).toBe(false)
    expect(store.isSettled('wt-1')).toBe(true)
    expect(storage.data.has(DESKTOP_TRIAGE_STORAGE_KEY)).toBe(true)

    // Rehydrate in a fresh store instance.
    const reloaded = createDesktopThreadTriageStore({ storage, now: () => now })
    expect(reloaded.isSettled('wt-1')).toBe(true)
    expect(reloaded.getSnapshot().undoEntry).toBeNull()

    expect(reloaded.restore('wt-1')).toBe(true)
    expect(reloaded.restore('wt-1')).toBe(false)
    expect(reloaded.isSettled('wt-1')).toBe(false)
    expect(storage.data.has(DESKTOP_TRIAGE_STORAGE_KEY)).toBe(false)
    store.dispose()
    reloaded.dispose()
  })

  it('supports 5-second undo window and expires undo cleanly after 5 seconds', () => {
    vi.useFakeTimers()
    const storage = createMemoryStorage()
    let now = 1_000
    const store = createDesktopThreadTriageStore({ storage, now: () => now })

    store.settle('wt-a', 'fix-login')
    expect(store.getSnapshot().undoEntry).toEqual({
      id: 'wt-a',
      label: 'fix-login',
      settledAt: 1_000,
      expiresAt: 1_000 + DESKTOP_TRIAGE_UNDO_WINDOW_MS
    })

    // Undo within 5 seconds restores wt-a and clears the undo entry.
    now = 4_500
    expect(store.undo()).toBe('wt-a')
    expect(store.isSettled('wt-a')).toBe(false)
    expect(store.getSnapshot().undoEntry).toBeNull()

    // Settle again and let the 5-second timer expire.
    now = 10_000
    store.settle('wt-b', 'refactor-ui')
    expect(store.getSnapshot().undoEntry?.id).toBe('wt-b')
    now = 15_001
    vi.advanceTimersByTime(DESKTOP_TRIAGE_UNDO_WINDOW_MS)
    expect(store.getSnapshot().undoEntry).toBeNull()
    expect(store.undo()).toBeNull()
    expect(store.isSettled('wt-b')).toBe(true)
    store.dispose()
  })

  it('rejects undo when clock has passed expiresAt even before timer callback fires', () => {
    vi.useFakeTimers()
    const storage = createMemoryStorage()
    let now = 2_000
    const store = createDesktopThreadTriageStore({ storage, now: () => now })

    store.settle('wt-late')
    now = 2_000 + DESKTOP_TRIAGE_UNDO_WINDOW_MS + 1
    expect(store.undo()).toBeNull()
    expect(store.isSettled('wt-late')).toBe(true)
    expect(store.getSnapshot().undoEntry).toBeNull()
    store.dispose()
  })

  it('recovers cleanly from corrupt localStorage and works in-memory when storage throws', () => {
    const corrupt = createMemoryStorage()
    corrupt.data.set(DESKTOP_TRIAGE_STORAGE_KEY, '{corrupt json')
    const fromCorrupt = createDesktopThreadTriageStore({ storage: corrupt })
    expect(fromCorrupt.getSnapshot().settledIds.size).toBe(0)

    const wrongVersion = createMemoryStorage()
    wrongVersion.data.set(
      DESKTOP_TRIAGE_STORAGE_KEY,
      JSON.stringify({ v: 99, settled: [['wt-1', 100]] })
    )
    expect(
      createDesktopThreadTriageStore({ storage: wrongVersion }).getSnapshot().settledIds.size
    ).toBe(0)

    const mixedInvalid = createMemoryStorage()
    mixedInvalid.data.set(
      DESKTOP_TRIAGE_STORAGE_KEY,
      JSON.stringify({ v: 1, settled: [['wt-ok', 42], ['', 10], ['wt-nan', 'bad'], null] })
    )
    const filtered = createDesktopThreadTriageStore({ storage: mixedInvalid })
    expect([...filtered.getSnapshot().settledIds]).toEqual(['wt-ok'])

    const throwing: DesktopTriageStorageLike = {
      getItem: () => {
        throw new Error('storage blocked')
      },
      setItem: () => {
        throw new Error('quota exceeded')
      },
      removeItem: () => {
        throw new Error('storage blocked')
      }
    }
    const fallback = createDesktopThreadTriageStore({ storage: throwing })
    expect(fallback.settle('wt-mem', 'memory-only')).toBe(true)
    expect(fallback.isSettled('wt-mem')).toBe(true)
    expect(fallback.undo()).toBe('wt-mem')
    expect(fallback.isSettled('wt-mem')).toBe(false)
    fromCorrupt.dispose()
    filtered.dispose()
    fallback.dispose()
  })
})
