import { BrowserGuestPriorityIndex } from '../../../shared/browser/guest-lifecycle/browser-guest-priority-index'
import type { SystemMemoryLevel } from '../../memory/system-memory-pressure'

/** A page seen more recently than this is never freed early, however low memory runs. */
export const EARLY_HIDDEN_MS = 10 * 60_000
/** Hidden pages kept loaded until their Memory Saver hours are up; the oldest beyond this go early. */
export const MAX_HIDDEN_LOADED_PAGES = 3

/** Pages that may be freed early, oldest hidden first: one per check while memory is low. It owns no timer. */
export function createBrowserPageUrgentDiscard<T>(sources: {
  now: () => number
  memoryLevel: () => SystemMemoryLevel
  /** Memory Saver on, the machine awake and no free request in flight. */
  ready: () => boolean
  dispatch: (pageId: string, entry: T) => void
}) {
  // Keyed by hiddenAt. A page leaves when it is sent, and a refused one stays out until it is hidden again.
  const candidates = new BrowserGuestPriorityIndex<T>()
  return {
    set: (pageId: string, entry: T, hiddenAt: number): void =>
      candidates.set(pageId, entry, hiddenAt),
    delete: (pageId: string): void => candidates.delete(pageId),
    peek: () => candidates.peek(),
    /** Runs on the app's existing memory sample tick; frees at most one page per call. */
    sample: (): void => {
      const next = candidates.peek()
      // The clock is read last: reading it keeps its heartbeat awake, which healthy memory must not.
      if (
        !next ||
        !sources.ready() ||
        sources.memoryLevel() === 'none' ||
        next.key + EARLY_HIDDEN_MS > sources.now()
      ) {
        return
      }
      candidates.pop()
      sources.dispatch(next.pageId, next.entry)
    },
    dispose: (): void => candidates.clear()
  }
}

/** The next page to free and when: its Memory Saver hours, or sooner while too many are loaded. */
export function nextDiscardDue<T>(
  // Protected pages count too: they take up memory whether or not they can be freed.
  waiting: BrowserGuestPriorityIndex<T>,
  early: Pick<BrowserGuestPriorityIndex<T>, 'peek'>,
  idleMs: number
): { pageId: string; entry: T; deadline: number; early: boolean } | undefined {
  const aged = waiting.peek()
  const extra = waiting.size > MAX_HIDDEN_LOADED_PAGES ? early.peek() : undefined
  if (aged && extra && extra.key + EARLY_HIDDEN_MS < aged.key + idleMs) {
    return { ...extra, deadline: extra.key + EARLY_HIDDEN_MS, early: true }
  }
  return aged && { ...aged, deadline: aged.key + idleMs, early: false }
}
