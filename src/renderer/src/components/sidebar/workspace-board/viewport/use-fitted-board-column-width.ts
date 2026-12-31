import { useCallback, useState } from 'react'
import {
  WORKSPACE_BOARD_COLUMN_WIDTH_DEFAULT,
  WORKSPACE_BOARD_COLUMN_WIDTH_MIN
} from '../../../../../../shared/workspace/status/workspace-statuses'

export const WORKSPACE_BOARD_LANE_GAP = 12

/** Narrows columns nobody has resized so the last one isn't cut off, down to the minimum width. */
export function useFittedBoardColumnWidth(
  storedWidth: number,
  laneCount: number
): { width: number; trackScroller: (element: HTMLElement | null) => (() => void) | undefined } {
  const [available, setAvailable] = useState<number | null>(null)
  const trackScroller = useCallback((element: HTMLElement | null) => {
    if (!element) {
      return undefined
    }
    setAvailable(element.clientWidth)
    const observer = new ResizeObserver(() => setAvailable(element.clientWidth))
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  if (storedWidth !== WORKSPACE_BOARD_COLUMN_WIDTH_DEFAULT || !available || laneCount === 0) {
    return { width: storedWidth, trackScroller }
  }
  const fitted = Math.floor((available - WORKSPACE_BOARD_LANE_GAP * (laneCount - 1)) / laneCount)
  return {
    width:
      fitted >= WORKSPACE_BOARD_COLUMN_WIDTH_MIN && fitted < storedWidth ? fitted : storedWidth,
    trackScroller
  }
}
