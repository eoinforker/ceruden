// Clean-room MIT persistent desktop Superhuman triage store for Ceruden threads.
import { create } from 'zustand'
import {
  CERUDEN_TRIAGE_SHELVES,
  CERUDEN_UNDO_WINDOW_MS,
  MAX_TRIAGE_UNDO_ENTRIES,
  createTriageUndoEntry,
  getShelfCounts,
  getThreadsForShelf,
  loadTriageSnapshot,
  persistTriageSnapshot,
  pickNextAdvanceTarget,
  type CerudenTriageShelf,
  type CerudenTriageThread,
  type CerudenTriageUndoEntry
} from './ceruden-desktop-triage-persistence'

export { CERUDEN_TRIAGE_SHELVES, CERUDEN_UNDO_WINDOW_MS, getShelfCounts, type CerudenTriageShelf }

export type CerudenDesktopTriageState = {
  readonly activeShelf: CerudenTriageShelf
  readonly selectedThreadId: string | null
  readonly threads: readonly CerudenTriageThread[]
  readonly undoStack: readonly CerudenTriageUndoEntry[]
  readonly setActiveShelf: (shelf: CerudenTriageShelf) => void
  readonly selectThread: (threadId: string | null) => void
  readonly setThreads: (threads: readonly CerudenTriageThread[]) => void
  readonly upsertThread: (thread: CerudenTriageThread) => void
  readonly moveThread: (
    threadId: string,
    targetShelf: CerudenTriageShelf,
    options?: {
      readonly snoozeUntil?: number | null
      readonly label?: string
      readonly now?: number
    }
  ) => void
  readonly snoozeThread: (threadId: string, untilMs: number, now?: number) => void
  readonly settleAndAdvance: (threadId?: string, now?: number) => string | null
  readonly wakeThreadEarly: (
    threadId: string,
    reason: 'approval' | 'error',
    now?: number
  ) => boolean
  readonly wakeExpiredSnoozed: (now?: number) => number
  readonly undoLast: (now?: number) => CerudenTriageUndoEntry | null
  readonly pruneExpiredUndo: (now?: number) => void
  readonly reset: () => void
}

const initialSnapshot = loadTriageSnapshot()

function saveCurrent(
  state: Pick<CerudenDesktopTriageState, 'activeShelf' | 'selectedThreadId' | 'threads'>
): void {
  persistTriageSnapshot({
    activeShelf: state.activeShelf,
    selectedThreadId: state.selectedThreadId,
    threads: state.threads
  })
}

export const useCerudenDesktopTriageStore = create<CerudenDesktopTriageState>((set, get) => ({
  activeShelf: initialSnapshot?.activeShelf ?? 'active',
  selectedThreadId: initialSnapshot?.selectedThreadId ?? null,
  threads: initialSnapshot?.threads ?? [],
  undoStack: [],

  setActiveShelf: (shelf) => {
    set({ activeShelf: shelf })
    saveCurrent(get())
  },

  selectThread: (threadId) => {
    set({ selectedThreadId: threadId })
    saveCurrent(get())
  },

  setThreads: (threads) => {
    set({ threads: [...threads] })
    saveCurrent(get())
  },

  upsertThread: (thread) => {
    set((state) => {
      const exists = state.threads.some((item) => item.id === thread.id)
      const nextThreads = exists
        ? state.threads.map((item) => (item.id === thread.id ? thread : item))
        : [...state.threads, thread]
      saveCurrent({
        activeShelf: state.activeShelf,
        selectedThreadId: state.selectedThreadId,
        threads: nextThreads
      })
      return { threads: nextThreads }
    })
  },

  moveThread: (threadId, targetShelf, options) => {
    const now = options?.now ?? Date.now()
    set((state) => {
      const current = state.threads.find((item) => item.id === threadId)
      if (!current || current.shelf === targetShelf) {
        return state
      }
      const nextThreads = state.threads.map((item) =>
        item.id === threadId
          ? {
              ...item,
              shelf: targetShelf,
              snoozeUntil: targetShelf === 'snoozed' ? (options?.snoozeUntil ?? null) : null,
              updatedAt: now
            }
          : item
      )
      const undo = createTriageUndoEntry(
        current,
        state.selectedThreadId,
        options?.label ?? `Moved "${current.title}" to ${targetShelf}`,
        now
      )
      const liveUndo = state.undoStack.filter((item) => item.expiresAt > now)
      saveCurrent({
        activeShelf: state.activeShelf,
        selectedThreadId: state.selectedThreadId,
        threads: nextThreads
      })
      return {
        threads: nextThreads,
        undoStack: [...liveUndo, undo].slice(-MAX_TRIAGE_UNDO_ENTRIES)
      }
    })
  },

  snoozeThread: (threadId, untilMs, now = Date.now()) => {
    get().moveThread(threadId, 'snoozed', { snoozeUntil: untilMs, label: 'Snoozed thread', now })
  },

  settleAndAdvance: (threadId, now = Date.now()) => {
    const state = get()
    const targetId =
      threadId ??
      state.selectedThreadId ??
      getThreadsForShelf(state.threads, state.activeShelf)[0]?.id ??
      null
    if (!targetId) {
      return null
    }
    const target = state.threads.find((item) => item.id === targetId)
    if (!target) {
      return null
    }
    const nextThreads = state.threads.map((item) =>
      item.id === targetId
        ? {
            ...item,
            shelf: 'settled' as const,
            snoozeUntil: null,
            hasPendingApproval: false,
            updatedAt: now
          }
        : item
    )
    const nextSelectedId = pickNextAdvanceTarget(nextThreads, state.activeShelf, targetId)
    const undo = createTriageUndoEntry(
      target,
      state.selectedThreadId,
      `Settled "${target.title}"`,
      now
    )
    const liveUndo = state.undoStack.filter((item) => item.expiresAt > now)
    set({
      threads: nextThreads,
      selectedThreadId: nextSelectedId,
      undoStack: [...liveUndo, undo].slice(-MAX_TRIAGE_UNDO_ENTRIES)
    })
    saveCurrent({
      activeShelf: state.activeShelf,
      selectedThreadId: nextSelectedId,
      threads: nextThreads
    })
    return nextSelectedId
  },

  wakeThreadEarly: (threadId, reason, now = Date.now()) => {
    const current = get().threads.find((item) => item.id === threadId)
    if (!current) {
      return false
    }
    const needsWake = current.shelf === 'snoozed' || current.shelf === 'settled'
    const nextThreads = get().threads.map((item) =>
      item.id === threadId
        ? {
            ...item,
            shelf: needsWake ? ('active' as const) : item.shelf,
            snoozeUntil: null,
            hasPendingApproval: reason === 'approval' ? true : item.hasPendingApproval,
            hasError: reason === 'error' ? true : item.hasError,
            updatedAt: now
          }
        : item
    )
    set({ threads: nextThreads })
    saveCurrent({
      activeShelf: get().activeShelf,
      selectedThreadId: get().selectedThreadId,
      threads: nextThreads
    })
    return needsWake
  },

  wakeExpiredSnoozed: (now = Date.now()) => {
    let woken = 0
    const nextThreads = get().threads.map((item) => {
      if (
        item.shelf === 'snoozed' &&
        typeof item.snoozeUntil === 'number' &&
        item.snoozeUntil <= now
      ) {
        woken += 1
        return { ...item, shelf: 'active' as const, snoozeUntil: null, updatedAt: now }
      }
      return item
    })
    if (woken > 0) {
      set({ threads: nextThreads })
      saveCurrent({
        activeShelf: get().activeShelf,
        selectedThreadId: get().selectedThreadId,
        threads: nextThreads
      })
    }
    return woken
  },

  undoLast: (now = Date.now()) => {
    const state = get()
    const valid = state.undoStack.filter((item) => item.expiresAt > now)
    const latest = valid.at(-1)
    if (!latest) {
      if (valid.length !== state.undoStack.length) {
        set({ undoStack: valid })
      }
      return null
    }
    const nextThreads = state.threads.map((item) =>
      item.id === latest.threadId
        ? {
            ...item,
            shelf: latest.previousShelf,
            snoozeUntil: latest.previousSnoozeUntil,
            updatedAt: now
          }
        : item
    )
    set({
      threads: nextThreads,
      selectedThreadId: latest.previousSelectedId,
      undoStack: valid.slice(0, -1)
    })
    saveCurrent({
      activeShelf: state.activeShelf,
      selectedThreadId: latest.previousSelectedId,
      threads: nextThreads
    })
    return latest
  },

  pruneExpiredUndo: (now = Date.now()) => {
    set((state) => {
      const valid = state.undoStack.filter((item) => item.expiresAt > now)
      return valid.length === state.undoStack.length ? state : { undoStack: valid }
    })
  },

  reset: () => {
    set({ activeShelf: 'active', selectedThreadId: null, threads: [], undoStack: [] })
    persistTriageSnapshot({ activeShelf: 'active', selectedThreadId: null, threads: [] })
  }
}))
