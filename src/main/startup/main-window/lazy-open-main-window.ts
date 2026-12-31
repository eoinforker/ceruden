import type { BrowserWindow } from 'electron'
import { loadBrowserHub } from '../../browser/hub/browser-hub-loader'
import { mainWindow } from '../../window/app-window-registry'
import type { MainWindowOpenOptions } from '../../window/main-window/main-window-contracts'
import { mainProcessState as state } from '../main-process-state'

/** Behind the fast window saved tabs left the hub unloaded; a window's webviews need its sessions. */
async function loadHubForWindow(): Promise<void> {
  if (!state.isServeMode) {
    return
  }
  try {
    await loadBrowserHub()
  } catch (error) {
    console.warn('[browser-hub] failed to load for the full window:', error)
  }
}

let openingMainWindow: Promise<BrowserWindow> | null = null

/** Coalesces concurrent opens across the dynamic controller import so two activations cannot create duplicate windows. */
export function openMainWindow(options: MainWindowOpenOptions = {}): Promise<BrowserWindow> {
  if (openingMainWindow) {
    return openingMainWindow
  }
  const existing = mainWindow()
  if (existing && !existing.isDestroyed()) {
    return Promise.resolve(existing)
  }
  let pending: Promise<BrowserWindow> | null = null
  pending = Promise.all([import('./main-window-controller'), loadHubForWindow()])
    .then(([{ openMainWindow: open }]) => {
      const current = mainWindow()
      return current && !current.isDestroyed() ? current : open(options)
    })
    .finally(() => {
      if (openingMainWindow === pending) {
        openingMainWindow = null
      }
    })
  openingMainWindow = pending
  return pending
}
