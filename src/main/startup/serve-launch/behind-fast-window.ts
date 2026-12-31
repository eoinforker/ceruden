import { app, type BrowserWindow } from 'electron'
import { Socket } from 'node:net'
import {
  ONBOARDING_FINAL_STEP,
  ONBOARDING_FLOW_VERSION
} from '../../../shared/onboarding/onboarding-defaults'
import { isHiddenHelperContents } from '../../browser/hidden-helper-window'
import {
  isEventLoopDelayProbeEnabled,
  startEventLoopDelayProbe
} from '../../diagnostics/event-loop-delay-probe'
import { getCanonicalUserDataPath } from '../../persistence/loading-store/user-data-path'
import { readMainPowerContext } from '../../power/read-main-power-context'
import { appWindows } from '../../window/app-window-registry'
import { mainProcessState as state } from '../main-process-state'
import { quitProcess } from '../quit/process-quit-request'
import { argvRequestsBehindFastWindow } from './serve-mode-argv'

export function isBehindFastWindow(): boolean {
  return argvRequestsBehindFastWindow(process.argv)
}

/** A server answers other people's devices; behind the fast window the desktop's own rules hold. */
export function isServer(): boolean {
  return state.isServeMode && !isBehindFastWindow()
}

let chromiumSurfaceOpened = false
let chromiumSurfaceListenerInstalled = false
const chromiumSurfaceTasks: (() => void)[] = []

function flushChromiumSurfaceTasks(): void {
  chromiumSurfaceOpened = true
  while (chromiumSurfaceTasks.length > 0) {
    chromiumSurfaceTasks.shift()?.()
  }
}

function ensureChromiumSurfaceWindowListener(): void {
  if (chromiumSurfaceListenerInstalled) {
    return
  }
  chromiumSurfaceListenerInstalled = true
  const wait = (): void => {
    app.once('browser-window-created', (_event: Electron.Event, window: BrowserWindow) => {
      if (isHiddenHelperContents(window.webContents)) {
        wait()
        return
      }
      flushChromiumSurfaceTasks()
    })
  }
  wait()
}

/** Triggers deferred Chromium default-session setup when a browser surface or custom proxy needs it. */
export function notifyChromiumSurfaceNeeded(): void {
  if (!chromiumSurfaceOpened) {
    flushChromiumSurfaceTasks()
  }
}

/** Defers tasks that materialize Chromium's defaultSession until a full window, browser hub, or custom proxy opens. */
export function runWhenChromiumSurfaceOpens(task: () => void, immediate = false): void {
  if (immediate || !isBehindFastWindow() || chromiumSurfaceOpened || appWindows().length > 0) {
    task()
    return
  }
  chromiumSurfaceTasks.push(task)
  ensureChromiumSurfaceWindowListener()
}

/** Applies initial proxy settings without materializing defaultSession behind the fast window unless a custom proxy URL is set. */
export function startDeferredDefaultSessionProxy(
  hasCustomProxy: boolean,
  applyProxy: () => Promise<void>,
  installGuard: () => void
): Promise<void> {
  if (hasCustomProxy) {
    notifyChromiumSurfaceNeeded()
  }
  const initial = applyProxy()
  runWhenChromiumSurfaceOpens(() => {
    installGuard()
    if (!hasCustomProxy) {
      void applyProxy()
    }
  })
  return initial
}

/** Behind the fast window, full-window-only watchdogs and samplers wait until the user opens the full window. */
export function runWhenFullWindowOpens(task: () => void, immediate = false): void {
  if (immediate || !isBehindFastWindow() || appWindows().length > 0) {
    task()
    return
  }
  const wait = (): void => {
    app.once('browser-window-created', (_event: Electron.Event, window: BrowserWindow) => {
      if (isHiddenHelperContents(window.webContents)) {
        wait()
        return
      }
      task()
    })
  }
  wait()
}

/** Test-only reset for deferred Chromium surface state. */
export function resetChromiumSurfaceDeferralForTests(): void {
  chromiumSurfaceOpened = false
  chromiumSurfaceListenerInstalled = false
  chromiumSurfaceTasks.length = 0
}

/** Defers the main-process event-loop delay probe behind the fast window unless explicitly enabled via env. */
export function startMainEventLoopDelayProbe(): void {
  runWhenFullWindowOpens(
    () =>
      startEventLoopDelayProbe(
        'main',
        getCanonicalUserDataPath(),
        process.env,
        readMainPowerContext
      ),
    isEventLoopDelayProbeEnabled(process.env)
  )
}

/** Avoid spawning the hang-watchdog worker thread behind the fast window until a full Electron window opens. */
export function deferHangWatchdogForFullWindow<
  T extends { setMenuBarIconSetting: (enabled: boolean) => void }
>(install: () => T | null): Pick<T, 'setMenuBarIconSetting'> | null {
  if (!isBehindFastWindow()) {
    return install()
  }
  let active: T | null = null
  let menuBarIconSetting: boolean | undefined
  runWhenFullWindowOpens(() => {
    active = install()
    if (menuBarIconSetting !== undefined) {
      active?.setMenuBarIconSetting(menuBarIconSetting)
    }
  })
  return {
    setMenuBarIconSetting: (enabled: boolean) => {
      menuBarIconSetting = enabled
      active?.setMenuBarIconSetting(enabled)
    }
  }
}

/** The fast window holds the other end of stdin, so its close or crash is seen at once. */
export function watchFastWindow(): void {
  if (!argvRequestsBehindFastWindow(process.argv)) {
    return
  }
  const gone = (): void => {
    state.fastWindowGone = true
    quitOnceUnseen()
  }
  try {
    ownerPipe().once('end', gone).once('close', gone).once('error', gone).resume()
  } catch {
    gone()
  }
}

/** On Windows Electron's `process.stdin` is an empty stand-in that ends at once, so the pipe itself is read. */
function ownerPipe(): NodeJS.ReadableStream {
  return process.platform === 'win32'
    ? new Socket({ fd: 0, readable: true, writable: false })
    : process.stdin
}

const isStarter = (path: string): boolean => /[\\/](Ceruden )?Home( \d+)?$/.test(path)

/** The fast window has a first-run setup of its own, so the full one does not ask the same again. */
export function skipSetupDoneInFastWindow(): void {
  const { store } = state
  if (!store || !argvRequestsBehindFastWindow(process.argv) || store.getOnboarding().closedAt) {
    return
  }
  // A new profile starts with a folder called Home, so that says nothing.
  if (store.getRepos().some(({ kind, path }) => kind !== 'folder' || !isStarter(path))) {
    store.updateOnboarding({
      flowVersion: ONBOARDING_FLOW_VERSION,
      closedAt: Date.now(),
      outcome: 'completed',
      lastCompletedStep: ONBOARDING_FINAL_STEP
    })
  }
}

/** An open full window keeps Ceruden running after the fast one closes. */
export function quitOnceUnseen(): void {
  if (state.fastWindowGone && appWindows().length === 0) {
    quitProcess()
  }
}
