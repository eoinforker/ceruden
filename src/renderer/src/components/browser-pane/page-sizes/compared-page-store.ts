import { useSyncExternalStore } from 'react'

let comparedPageId: string | null = null
const listeners = new Set<() => void>()

/** One page at a time, and never remembered: comparing is something you ask for. */
export function setComparedPage(browserPageId: string | null): void {
  comparedPageId = browserPageId
  for (const listener of listeners) {
    listener()
  }
}

export function useIsPageCompared(browserPageId: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => comparedPageId === browserPageId
  )
}
