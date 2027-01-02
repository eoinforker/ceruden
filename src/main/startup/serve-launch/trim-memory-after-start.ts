import { app, BrowserWindow, powerMonitor } from 'electron'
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

const HANDS_OFF_SECONDS = 3

const isBeingUsed = (): boolean =>
  BrowserWindow.getFocusedWindow() !== null && powerMonitor.getSystemIdleTime() < HANDS_OFF_SECONDS

/** The full window trims too, but only once nobody has typed or moved the pointer for a moment. */
export function trimMemoryBetweenUses(): void {
  trimHeapAfterStart(undefined, undefined, isBeingUsed)
  app.on('browser-window-blur', () => scheduleIdleHeapTrim(undefined, isBeingUsed))
}
