import { appWindows } from '../../window/app-window-registry'
import { scheduleIdleHeapTrim, trimHeapAfterStart } from './trim-heap-when-quiet'

const hasOpenWindow = (): boolean => appWindows().length > 0

/** Coalesced quiet-time heap compaction after idle agents retire behind the fast window. */
export function scheduleIdleMemoryTrim(): void {
  scheduleIdleHeapTrim(hasOpenWindow)
}

export function trimMemoryAfterStart(): void {
  trimHeapAfterStart(hasOpenWindow)
}
