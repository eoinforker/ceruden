import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Platform } from 'react-native'
import {
  useAnimatedRef,
  useScrollOffset,
  useSharedValue,
  type SharedValue
} from 'react-native-reanimated'
import { useReduceMotion } from '../../platform/accessibility/use-reduced-motion'
import type { NavBarScrollProps } from '../nav-bar/NavBar'

// Long enough to see the mark settle, however fast the reply came.
const MIN_FLOAT_MS = 1100
export const DISSOLVE_MS = 260
// A list unmounted mid-drag never reports the release.
const LOST_RELEASE_MS = 4000

/** `armed` waits for the finger to lift; `floating` and `settled` are free of the line; `leaving` dissolves. */
export type FoxRefreshPhase = 'rest' | 'armed' | 'floating' | 'settled' | 'leaving'

export type FoxRefresh = {
  /** Whether the fox is drawn here; if not, the native spinner shows as usual. */
  shown: boolean
  phase: FoxRefreshPhase
  offset: SharedValue<number>
  /** Counts new pulls, so the drawing can start each one clean. */
  pulls: SharedValue<number>
  /** What the native control is told: open until the mark has gone. */
  refreshing: boolean
  scrollProps: NavBarScrollProps
}

/** Pull to refresh's state for one list: spread `scrollProps` on it and wrap it in a FoxRefreshStage. */
export function useFoxRefresh(list: NavBarScrollProps, refreshing: boolean): FoxRefresh {
  // Android's SwipeRefreshLayout reports no pull distance, and Reduce Motion gets the system's own control.
  const reduceMotion = useReduceMotion()
  const shown = Platform.OS === 'ios' && !reduceMotion
  const listRef = useAnimatedRef()
  const offset = useScrollOffset(listRef)
  const pulls = useSharedValue(0)
  const dragging = useRef(false)
  const [phase, setPhase] = useState<FoxRefreshPhase>('rest')

  if (shown && refreshing && phase === 'rest') {
    setPhase('armed')
  } else if (!shown && phase !== 'rest') {
    setPhase('rest')
  } else if (phase === 'settled' && !refreshing) {
    setPhase('leaving')
  }

  useEffect(() => {
    if (phase === 'rest' || phase === 'settled') {
      return
    }
    const [next, delay]: [FoxRefreshPhase, number] =
      phase === 'armed'
        ? ['floating', dragging.current ? LOST_RELEASE_MS : 0]
        : phase === 'floating'
          ? ['settled', MIN_FLOAT_MS]
          : ['rest', DISSOLVE_MS]
    const timer = setTimeout(() => setPhase(next), delay)
    return () => clearTimeout(timer)
  }, [phase])

  const release = useCallback(() => {
    dragging.current = false
    setPhase((now) => (now === 'armed' ? 'floating' : now))
  }, [])
  const scrollProps = useMemo(
    () => ({
      ...list,
      ref: (node: unknown) => {
        list.ref(node)
        // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: React hands a list's ref only that list or null; NavBar types it unknown because the lists differ.
        listRef(node as Parameters<typeof listRef>[0])
        if (!node) {
          dragging.current = false
        }
      },
      onScrollBeginDrag: () => {
        dragging.current = true
        pulls.set(pulls.get() + 1)
      },
      onScrollEndDrag: release
    }),
    [list, listRef, pulls, release]
  )
  return {
    shown,
    phase,
    offset,
    pulls,
    refreshing: shown ? refreshing || phase !== 'rest' : refreshing,
    scrollProps
  }
}
