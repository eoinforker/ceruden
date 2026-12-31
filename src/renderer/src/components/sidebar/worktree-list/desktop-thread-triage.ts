export const DESKTOP_TRIAGE_STORAGE_KEY = 'perient.desktopTriage.v1'
export const DESKTOP_TRIAGE_UNDO_WINDOW_MS = 5_000
const MAX_SETTLED_ENTRIES = 500

export type DesktopTriageUndoEntry = {
  readonly id: string
  readonly label?: string
  readonly settledAt: number
  readonly expiresAt: number
}

export type DesktopTriageSnapshot = {
  readonly settledIds: ReadonlySet<string>
  readonly settledAtById: ReadonlyMap<string, number>
  readonly undoEntry: DesktopTriageUndoEntry | null
}

export type DesktopTriageStorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

const isValidEntry = (e: unknown): e is [string, number] =>
  Array.isArray(e) &&
  typeof e[0] === 'string' &&
  e[0].length > 0 &&
  typeof e[1] === 'number' &&
  Number.isFinite(e[1]) &&
  e[1] >= 0

function loadSettled(storage: DesktopTriageStorageLike | null): Map<string, number> {
  try {
    const raw = storage?.getItem(DESKTOP_TRIAGE_STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : null
    const list =
      parsed && typeof parsed === 'object' && (parsed as { v?: unknown }).v === 1
        ? (parsed as { settled?: unknown }).settled
        : null
    return Array.isArray(list)
      ? new Map(list.filter(isValidEntry).slice(-MAX_SETTLED_ENTRIES))
      : new Map()
  } catch {
    return new Map()
  }
}

export function createDesktopThreadTriageStore(options?: {
  storage?: DesktopTriageStorageLike | null
  now?: () => number
  undoWindowMs?: number
}) {
  let storage = options?.storage ?? null
  if (options?.storage === undefined && typeof window !== 'undefined') {
    try {
      storage = window.localStorage
    } catch {
      storage = null
    }
  }
  const now = options?.now ?? Date.now
  const undoWindowMs = Math.max(0, options?.undoWindowMs ?? DESKTOP_TRIAGE_UNDO_WINDOW_MS)
  const settled = loadSettled(storage)
  const listeners = new Set<() => void>()
  let undoEntry: DesktopTriageUndoEntry | null = null
  let undoTimer: ReturnType<typeof setTimeout> | null = null
  const snap = (): DesktopTriageSnapshot => ({
    settledIds: new Set(settled.keys()),
    settledAtById: new Map(settled),
    undoEntry
  })
  let snapshot = snap()
  const emit = (): void => {
    snapshot = snap()
    listeners.forEach((fn) => fn())
  }
  const setUndo = (next: DesktopTriageUndoEntry | null): void => {
    if (undoTimer !== null) {
      clearTimeout(undoTimer)
    }
    undoEntry = next
    undoTimer =
      next && undoWindowMs > 0 ? setTimeout(() => (setUndo(null), emit()), undoWindowMs) : null
  }
  const commit = (shouldEmit = true): void => {
    try {
      if (storage && settled.size === 0) {
        storage.removeItem(DESKTOP_TRIAGE_STORAGE_KEY)
      } else if (storage) {
        const data = JSON.stringify({ v: 1, settled: [...settled.entries()] })
        storage.setItem(DESKTOP_TRIAGE_STORAGE_KEY, data)
      }
    } catch {
      // Fall back to in-memory triage when storage throws.
    }
    if (shouldEmit) {
      emit()
    }
  }
  return {
    getSnapshot: (): DesktopTriageSnapshot => snapshot,
    isSettled: (id: string): boolean => settled.has(id),
    subscribe: (fn: () => void): (() => void) => (
      listeners.add(fn),
      () => void listeners.delete(fn)
    ),
    settle: (id: string, label?: string): boolean => {
      if (!id || settled.has(id)) {
        return false
      }
      const settledAt = now()
      settled.set(id, settledAt)
      if (settled.size > MAX_SETTLED_ENTRIES) {
        settled.delete(settled.keys().next().value ?? '')
      }
      setUndo({ id, ...(label ? { label } : {}), settledAt, expiresAt: settledAt + undoWindowMs })
      commit()
      return true
    },
    restore: (id: string): boolean => {
      if (!id || !settled.delete(id)) {
        return false
      }
      if (undoEntry?.id === id) {
        setUndo(null)
      }
      commit()
      return true
    },
    undo: (): string | null => {
      if (!undoEntry) {
        return null
      }
      const { id, expiresAt } = undoEntry
      setUndo(null)
      if (now() <= expiresAt) {
        settled.delete(id)
        commit()
        return id
      }
      emit()
      return null
    },
    dismissUndo: (): void => {
      if (undoEntry !== null) {
        setUndo(null)
        emit()
      }
    },
    clear: (): void => {
      const changed = settled.size > 0 || undoEntry !== null
      settled.clear()
      setUndo(null)
      commit(changed)
    },
    dispose: (): void => {
      setUndo(null)
      listeners.clear()
    }
  }
}

export const desktopThreadTriageStore = createDesktopThreadTriageStore()
