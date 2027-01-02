import { describe, expect, it, vi } from 'vitest'

const registeredSyncListeners = new Map<string, (event: { returnValue?: unknown }) => unknown>()

vi.mock('electron', () => ({
  app: { setLoginItemSettings: vi.fn() },
  BrowserWindow: { getAllWindows: () => [] },
  ipcMain: {
    handle: vi.fn(),
    on: (channel: string, listener: (event: { returnValue?: unknown }) => unknown) => {
      registeredSyncListeners.set(channel, listener)
    }
  }
}))

vi.mock('./lazy-settings-import-and-app-icon-ipc', () => ({
  registerLazySettingsImportAndAppIconHandlers: vi.fn()
}))

import { registerSettingsHandlers } from './settings'
import type { Store } from '../../persistence/loading-store/store'

function fakeStore(partial: Record<string, unknown>): Store {
  // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test double supplies only the Store methods read by registerSettingsHandlers.
  return partial as unknown as Store
}

describe('settings:get-sync IPC handler', () => {
  it('sets event.returnValue synchronously without returning a Promise', () => {
    registeredSyncListeners.clear()
    const fakeSettings = { theme: 'dark', experimentalSharedCodexServers: false }
    const store = fakeStore({
      onSettingsChanged: vi.fn(),
      getSettings: vi.fn(() => fakeSettings)
    })

    registerSettingsHandlers(store)
    const listener = registeredSyncListeners.get('settings:get-sync')
    expect(listener).toBeTypeOf('function')

    const event: { returnValue?: unknown } = {}
    const returnResult = listener!(event)
    expect(returnResult).toBeUndefined()
    expect(event.returnValue).toEqual(fakeSettings)
  })

  it('always sets event.returnValue to null synchronously if store.getSettings throws', () => {
    registeredSyncListeners.clear()
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const store = fakeStore({
      onSettingsChanged: vi.fn(),
      getSettings: vi.fn(() => {
        throw new Error('corrupt store')
      })
    })

    registerSettingsHandlers(store)
    const listener = registeredSyncListeners.get('settings:get-sync')!
    const event: { returnValue?: unknown } = {}
    listener(event)
    expect(event.returnValue).toBeNull()
    warn.mockRestore()
  })
})
