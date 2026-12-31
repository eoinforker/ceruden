import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'

const appEmitter = new EventEmitter()
const windowsRef: { value: unknown[] } = { value: [] }
const hiddenSet = new WeakSet<object>()

vi.mock('electron', () => ({
  app: appEmitter
}))

vi.mock('../../browser/hidden-helper-window', () => ({
  isHiddenHelperContents: (contents: object) => hiddenSet.has(contents)
}))

vi.mock('../../window/app-window-registry', () => ({
  appWindows: () => windowsRef.value
}))

const originalArgv = [...process.argv]

afterEach(async () => {
  process.argv = [...originalArgv]
  windowsRef.value = []
  appEmitter.removeAllListeners()
  const { resetChromiumSurfaceDeferralForTests } = await import('./behind-fast-window')
  resetChromiumSurfaceDeferralForTests()
})

describe('behind-fast-window deferral helpers', () => {
  it('runs immediately outside --behind-fast-window', async () => {
    process.argv = ['electron', '.']
    const { isBehindFastWindow, runWhenFullWindowOpens } = await import('./behind-fast-window')
    expect(isBehindFastWindow()).toBe(false)
    const task = vi.fn()
    runWhenFullWindowOpens(task)
    expect(task).toHaveBeenCalledTimes(1)
  })

  it('defers tasks behind the fast window until a non-helper BrowserWindow is created', async () => {
    process.argv = ['electron', '.', '--serve', '--behind-fast-window']
    const { isBehindFastWindow, runWhenFullWindowOpens } = await import('./behind-fast-window')
    expect(isBehindFastWindow()).toBe(true)

    const task = vi.fn()
    runWhenFullWindowOpens(task)
    expect(task).not.toHaveBeenCalled()

    const helperContents = {}
    hiddenSet.add(helperContents)
    appEmitter.emit('browser-window-created', {}, { webContents: helperContents })
    expect(task).not.toHaveBeenCalled()

    appEmitter.emit('browser-window-created', {}, { webContents: {} })
    expect(task).toHaveBeenCalledTimes(1)
  })

  it('defers Chromium default-session tasks behind the fast window until notified or a full window opens', async () => {
    process.argv = ['electron', '.', '--serve', '--behind-fast-window']
    const { notifyChromiumSurfaceNeeded, runWhenChromiumSurfaceOpens } =
      await import('./behind-fast-window')

    const task = vi.fn()
    runWhenChromiumSurfaceOpens(task)
    expect(task).not.toHaveBeenCalled()

    notifyChromiumSurfaceNeeded()
    expect(task).toHaveBeenCalledTimes(1)

    const lateTask = vi.fn()
    runWhenChromiumSurfaceOpens(lateTask)
    expect(lateTask).toHaveBeenCalledTimes(1)
  })

  it('defers hang watchdog installation behind the fast window and replays menu-bar setting once opened', async () => {
    process.argv = ['electron', '.', '--serve', '--behind-fast-window']
    const { deferHangWatchdogForFullWindow } = await import('./behind-fast-window')
    const setMenuBarIconSetting = vi.fn()
    const install = vi.fn(() => ({ setMenuBarIconSetting }))

    const handle = deferHangWatchdogForFullWindow(install)
    expect(install).not.toHaveBeenCalled()

    handle?.setMenuBarIconSetting(false)
    expect(setMenuBarIconSetting).not.toHaveBeenCalled()

    appEmitter.emit('browser-window-created', {}, { webContents: {} })
    expect(install).toHaveBeenCalledTimes(1)
    expect(setMenuBarIconSetting).toHaveBeenCalledWith(false)

    handle?.setMenuBarIconSetting(true)
    expect(setMenuBarIconSetting).toHaveBeenLastCalledWith(true)
  })
})
