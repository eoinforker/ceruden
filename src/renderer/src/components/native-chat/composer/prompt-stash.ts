export const PROMPT_STASH_STORAGE_KEY = 'perient.promptStash.v1'
export const PROMPT_STASH_SUGGEST_MIN_CHARS = 40

const MAX_STASHED_SCOPES = 32
const MAX_ENTRIES_PER_SCOPE = 3
const MAX_STASH_CHARS = 64_000

export type PromptStashEntry = {
  readonly text: string
  readonly stashedAt: number
}

export type PromptStashStorageLike = {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

type PromptStashSnapshot = {
  readonly entries: readonly PromptStashEntry[]
}

const EMPTY_SNAPSHOT: PromptStashSnapshot = { entries: [] }

function resolveLocalStorage(): PromptStashStorageLike | null {
  try {
    return typeof window !== 'undefined' && window.localStorage ? window.localStorage : null
  } catch {
    return null
  }
}

function pruneScopeCount(scopes: Map<string, PromptStashEntry[]>): void {
  if (scopes.size <= MAX_STASHED_SCOPES) {
    return
  }
  const ranked = [...scopes.entries()].sort(
    (a, b) => (a[1].at(-1)?.stashedAt ?? 0) - (b[1].at(-1)?.stashedAt ?? 0)
  )
  for (let i = 0; i < scopes.size - MAX_STASHED_SCOPES; i += 1) {
    scopes.delete(ranked[i][0])
  }
}

function loadScopes(storage: PromptStashStorageLike | null): Map<string, PromptStashEntry[]> {
  const scopes = new Map<string, PromptStashEntry[]>()
  if (!storage) {
    return scopes
  }
  try {
    const raw = storage.getItem(PROMPT_STASH_STORAGE_KEY)
    if (!raw) {
      return scopes
    }
    const parsed: unknown = JSON.parse(raw)
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      (parsed as { v?: unknown }).v !== 1 ||
      typeof (parsed as { scopes?: unknown }).scopes !== 'object' ||
      (parsed as { scopes?: unknown }).scopes === null
    ) {
      return scopes
    }
    for (const [scopeId, rawEntries] of Object.entries(
      (parsed as { scopes: Record<string, unknown> }).scopes
    )) {
      if (!scopeId || !Array.isArray(rawEntries)) {
        continue
      }
      const entries: PromptStashEntry[] = []
      for (const item of rawEntries) {
        if (
          item &&
          typeof item === 'object' &&
          typeof (item as { text?: unknown }).text === 'string' &&
          typeof (item as { stashedAt?: unknown }).stashedAt === 'number' &&
          Number.isFinite((item as { stashedAt: number }).stashedAt)
        ) {
          const text = (item as { text: string }).text.slice(0, MAX_STASH_CHARS)
          if (text.trim().length > 0) {
            entries.push({ text, stashedAt: (item as { stashedAt: number }).stashedAt })
          }
        }
      }
      if (entries.length > 0) {
        scopes.set(scopeId, entries.slice(-MAX_ENTRIES_PER_SCOPE))
      }
    }
    pruneScopeCount(scopes)
  } catch {
    // Recover silently from corrupt or restricted storage; keep in-memory state clean.
  }
  return scopes
}

export function shouldOfferPromptStash(draft: string): boolean {
  const trimmed = draft.trim()
  return trimmed.length >= PROMPT_STASH_SUGGEST_MIN_CHARS || trimmed.includes('\n')
}

export function createPromptStashStore(options?: {
  storage?: PromptStashStorageLike | null
  now?: () => number
}) {
  const storage = options?.storage === undefined ? resolveLocalStorage() : options.storage
  const now = options?.now ?? Date.now
  const scopes = loadScopes(storage)
  const snapshots = new Map<string, PromptStashSnapshot>()
  const listeners = new Set<() => void>()

  const notify = (): void => {
    listeners.forEach((listener) => listener())
  }

  const persist = (): void => {
    if (!storage) {
      return
    }
    try {
      if (scopes.size === 0) {
        storage.removeItem(PROMPT_STASH_STORAGE_KEY)
        return
      }
      storage.setItem(
        PROMPT_STASH_STORAGE_KEY,
        JSON.stringify({ v: 1, scopes: Object.fromEntries(scopes.entries()) })
      )
    } catch {
      // Fall back to in-memory stash when storage is unavailable or over quota.
    }
  }

  const syncSnapshot = (scopeId: string): void => {
    const entries = scopes.get(scopeId)
    if (!entries || entries.length === 0) {
      snapshots.delete(scopeId)
    } else {
      snapshots.set(scopeId, { entries: [...entries] })
    }
  }

  const getSnapshot = (scopeId: string): PromptStashSnapshot => {
    if (!scopeId) {
      return EMPTY_SNAPSHOT
    }
    let snapshot = snapshots.get(scopeId)
    if (!snapshot) {
      const entries = scopes.get(scopeId)
      if (!entries || entries.length === 0) {
        return EMPTY_SNAPSHOT
      }
      snapshot = { entries: [...entries] }
      snapshots.set(scopeId, snapshot)
    }
    return snapshot
  }

  const stash = (scopeId: string, rawText: string): boolean => {
    if (!scopeId || rawText.trim().length === 0) {
      return false
    }
    const text = rawText.slice(0, MAX_STASH_CHARS)
    const deduped = (scopes.get(scopeId) ?? []).filter((entry) => entry.text !== text)
    deduped.push({ text, stashedAt: now() })
    scopes.set(scopeId, deduped.slice(-MAX_ENTRIES_PER_SCOPE))
    pruneScopeCount(scopes)
    syncSnapshot(scopeId)
    persist()
    notify()
    return true
  }

  const pop = (scopeId: string): PromptStashEntry | null => {
    const current = scopeId ? scopes.get(scopeId) : undefined
    const entry = current?.at(-1)
    if (!current || !entry) {
      return null
    }
    const next = current.slice(0, -1)
    if (next.length === 0) {
      scopes.delete(scopeId)
    } else {
      scopes.set(scopeId, next)
    }
    syncSnapshot(scopeId)
    persist()
    notify()
    return entry
  }

  const peek = (scopeId: string): PromptStashEntry | null =>
    getSnapshot(scopeId).entries.at(-1) ?? null

  const clear = (scopeId?: string): void => {
    if (scopeId === undefined) {
      if (scopes.size === 0) {
        return
      }
      scopes.clear()
      snapshots.clear()
    } else if (scopes.delete(scopeId)) {
      snapshots.delete(scopeId)
    } else {
      return
    }
    persist()
    notify()
  }

  const subscribe = (listener: () => void): (() => void) => {
    listeners.add(listener)
    return () => listeners.delete(listener)
  }

  return { getSnapshot, stash, pop, peek, clear, subscribe }
}

export const promptStashStore = createPromptStashStore()
