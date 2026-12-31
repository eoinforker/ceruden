import { useCallback, useRef } from 'react'
import {
  collapsePatchesByTarget,
  type CollapsedTargetEdits,
  type ManualEditPatch
} from '../../../../shared/studio'

type PageWatcher = {
  watchPage: (edits: readonly CollapsedTargetEdits[]) => void
  stopWatchingPage: () => void
}

/** Holds a preview until the page shows the written version, then lets the page speak for itself. */
export function useStudioSettlingEdits(settle: (patches: readonly ManualEditPatch[]) => void) {
  const watcherRef = useRef<PageWatcher | null>(null)
  const waitingRef = useRef<readonly ManualEditPatch[]>([])
  const onUpdatedRef = useRef<((unmatched: readonly string[]) => void) | null>(null)

  const connect = useCallback((watcher: PageWatcher) => {
    watcherRef.current = watcher
    return () => {
      watcherRef.current = null
    }
  }, [])

  const begin = useCallback(
    (patches: readonly ManualEditPatch[], onUpdated?: (unmatched: readonly string[]) => void) => {
      waitingRef.current = patches
      onUpdatedRef.current = onUpdated ?? null
      watcherRef.current?.watchPage(collapsePatchesByTarget(patches))
    },
    []
  )

  const cancel = useCallback(() => {
    waitingRef.current = []
    onUpdatedRef.current = null
    watcherRef.current?.stopWatchingPage()
  }, [])

  const finish = useCallback(
    (unmatched: readonly string[]) => {
      const patches = waitingRef.current
      const onUpdated = onUpdatedRef.current
      waitingRef.current = []
      onUpdatedRef.current = null
      settle(patches)
      onUpdated?.(unmatched)
    },
    [settle]
  )

  return { connect, begin, cancel, finish }
}
