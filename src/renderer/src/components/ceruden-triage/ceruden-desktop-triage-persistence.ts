// Pure types, persistence helpers, and shelf selectors for Ceruden desktop triage.

export type CerudenTriageShelf = 'pinned' | 'active' | 'working' | 'snoozed' | 'settled'

export const CERUDEN_TRIAGE_SHELVES: readonly CerudenTriageShelf[] = [
  'pinned',
  'active',
  'working',
  'snoozed',
  'settled'
]

export const CERUDEN_UNDO_WINDOW_MS = 5_000
export const MAX_TRIAGE_UNDO_ENTRIES = 20
const TRIAGE_STORAGE_KEY = 'ceruden.desktop.triage.v1'

export type CerudenTriageThread = {
  readonly id: string
  readonly title: string
  readonly shelf: CerudenTriageShelf
  readonly snoozeUntil?: number | null
  readonly hasPendingApproval?: boolean
  readonly hasError?: boolean
  readonly updatedAt: number
  readonly modelLabel?: string
}

export type CerudenTriageUndoEntry = {
  readonly id: string
  readonly threadId: string
  readonly threadTitle: string
  readonly previousShelf: CerudenTriageShelf
  readonly previousSnoozeUntil: number | null
  readonly previousSelectedId: string | null
  readonly label: string
  readonly expiresAt: number
}

export type PersistedTriageSnapshot = {
  readonly activeShelf: CerudenTriageShelf
  readonly selectedThreadId: string | null
  readonly threads: readonly CerudenTriageThread[]
}

let undoSeq = 1

export function loadTriageSnapshot(): PersistedTriageSnapshot | null {
  if (globalThis.localStorage === undefined) {
    return null
  }
  try {
    const raw = globalThis.localStorage.getItem(TRIAGE_STORAGE_KEY)
    if (!raw) {
      return null
    }
    const parsed: unknown = JSON.parse(raw)
    if (typeof parsed !== 'object' || parsed === null) {
      return null
    }
    const rec = parsed as Record<string, unknown>
    const activeShelf =
      typeof rec.activeShelf === 'string' &&
      CERUDEN_TRIAGE_SHELVES.includes(rec.activeShelf as CerudenTriageShelf)
        ? (rec.activeShelf as CerudenTriageShelf)
        : 'active'
    const selectedThreadId = typeof rec.selectedThreadId === 'string' ? rec.selectedThreadId : null
    const threads = Array.isArray(rec.threads)
      ? (rec.threads as CerudenTriageThread[]).filter(
          (item) =>
            typeof item === 'object' &&
            item !== null &&
            typeof item.id === 'string' &&
            typeof item.title === 'string' &&
            CERUDEN_TRIAGE_SHELVES.includes(item.shelf)
        )
      : []
    return { activeShelf, selectedThreadId, threads }
  } catch {
    return null
  }
}

export function persistTriageSnapshot(snapshot: PersistedTriageSnapshot): void {
  if (globalThis.localStorage === undefined) {
    return
  }
  try {
    globalThis.localStorage.setItem(TRIAGE_STORAGE_KEY, JSON.stringify(snapshot))
  } catch {
    // Ignore quota/storage errors in restricted contexts.
  }
}

export function getShelfCounts(
  threads: readonly CerudenTriageThread[]
): Record<CerudenTriageShelf, number> {
  const counts: Record<CerudenTriageShelf, number> = {
    pinned: 0,
    active: 0,
    working: 0,
    snoozed: 0,
    settled: 0
  }
  for (const thread of threads) {
    counts[thread.shelf] += 1
  }
  return counts
}

export function getThreadsForShelf(
  threads: readonly CerudenTriageThread[],
  shelf: CerudenTriageShelf
): CerudenTriageThread[] {
  return threads
    .filter((thread) => thread.shelf === shelf)
    .toSorted((a, b) => b.updatedAt - a.updatedAt)
}

export function pickNextAdvanceTarget(
  threads: readonly CerudenTriageThread[],
  preferredShelf: CerudenTriageShelf,
  settledId: string
): string | null {
  const sameShelf = getThreadsForShelf(threads, preferredShelf).find((t) => t.id !== settledId)
  if (sameShelf) {
    return sameShelf.id
  }
  for (const fallbackShelf of ['pinned', 'active', 'working'] as const) {
    const candidate = getThreadsForShelf(threads, fallbackShelf).find((t) => t.id !== settledId)
    if (candidate) {
      return candidate.id
    }
  }
  return null
}

export function createTriageUndoEntry(
  thread: CerudenTriageThread,
  previousSelectedId: string | null,
  label: string,
  now: number
): CerudenTriageUndoEntry {
  const entry: CerudenTriageUndoEntry = {
    id: `undo-${now.toString(36)}-${undoSeq}`,
    threadId: thread.id,
    threadTitle: thread.title,
    previousShelf: thread.shelf,
    previousSnoozeUntil: thread.snoozeUntil ?? null,
    previousSelectedId,
    label,
    expiresAt: now + CERUDEN_UNDO_WINDOW_MS
  }
  undoSeq += 1
  return entry
}
