import { describe, expect, it, vi } from 'vitest'

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getPath: () => '/tmp',
    getAppPath: () => '/tmp',
    getName: () => 'Ceruden'
  },
  BrowserWindow: Object.assign(function BrowserWindow() {}, {
    getAllWindows: () => [],
    getFocusedWindow: () => null,
    fromWebContents: () => null
  }),
  nativeTheme: {
    shouldUseDarkColors: false,
    prefersReducedTransparency: false,
    on: () => {},
    off: () => {}
  },
  powerMonitor: { on: () => {}, removeListener: () => {} },
  screen: {
    getPrimaryDisplay: () => ({ workAreaSize: { width: 1200, height: 800 } }),
    getAllDisplays: () => []
  },
  ipcMain: { handle: () => {}, on: () => {}, removeHandler: () => {}, removeListener: () => {} },
  session: { defaultSession: {}, fromPartition: () => ({}) },
  webContents: { fromId: () => null, getAllWebContents: () => [] }
}))

import { resolveInitialWindowAppearance } from './createMainWindow'

const baseSettings = {
  pluginSystemEnabled: true,
  disabledPlugins: [] as string[]
}

describe('resolveInitialWindowAppearance', () => {
  it('matches persisted Ceruden themes and respects system preference', () => {
    expect(resolveInitialWindowAppearance(undefined, false)).toEqual({
      dark: false,
      backgroundColor: '#f6f3ec'
    })
    expect(resolveInitialWindowAppearance(undefined, true)).toEqual({
      dark: true,
      backgroundColor: '#0b0f13'
    })
    expect(
      resolveInitialWindowAppearance(
        {
          ...baseSettings,
          theme: 'system',
          pluginAppThemeDark: 'plugin:perient.perient-themes/perient-north'
        },
        true
      )
    ).toEqual({ dark: true, backgroundColor: '#081015' })
    expect(
      resolveInitialWindowAppearance(
        {
          ...baseSettings,
          theme: 'system',
          pluginAppThemeLight: 'plugin:perient.perient-themes/herdr-paper'
        },
        false
      )
    ).toEqual({ dark: false, backgroundColor: '#f6f6f6' })
    expect(
      resolveInitialWindowAppearance(
        {
          ...baseSettings,
          theme: 'dark',
          pluginAppThemeDark: 'plugin:perient.perient-themes/perient-wisteria'
        },
        false
      )
    ).toEqual({ dark: true, backgroundColor: '#151529' })
    expect(
      resolveInitialWindowAppearance(
        {
          ...baseSettings,
          theme: 'dark',
          pluginAppThemeDark: 'plugin:perient.perient-themes/herdr-moss'
        },
        false
      )
    ).toEqual({ dark: true, backgroundColor: '#151c19' })
  })

  it('falls back when the theme plugin is disabled or slot polarity is mismatched', () => {
    expect(
      resolveInitialWindowAppearance(
        {
          ...baseSettings,
          theme: 'dark',
          pluginAppThemeDark: 'plugin:perient.perient-themes/perient-north',
          disabledPlugins: ['perient.perient-themes']
        },
        true
      )
    ).toEqual({ dark: true, backgroundColor: '#0b0f13' })
    expect(
      resolveInitialWindowAppearance(
        {
          ...baseSettings,
          theme: 'dark',
          pluginAppThemeDark: 'plugin:perient.perient-themes/herdr-paper'
        },
        true
      )
    ).toEqual({ dark: true, backgroundColor: '#0b0f13' })
  })
})
