// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PluginTerminalThemeRegistration } from '../../../../shared/plugins/artifacts/plugin-terminal-theme-artifact'
import {
  applyAtmosphere,
  applyThemePreference,
  buildAtmosphereUpdate,
  isAtmosphereId,
  ATMOSPHERES,
  DAYLIGHT_THEME_ID,
  HAZEL_THEME_ID,
  NIGHT_THEME_ID,
  MOSS_THEME_ID,
  NORTH_THEME_ID,
  PAPER_THEME_ID,
  QUICK_ATMOSPHERES,
  CERUDEN_THEMES_PLUGIN_KEY,
  WISTERIA_THEME_ID,
  resolveAtmosphere
} from './atmosphere'

function makeTerminalTheme(
  id: `plugin:${string}`,
  label: string,
  mode: 'light' | 'dark',
  background: string
): PluginTerminalThemeRegistration {
  return {
    id,
    label,
    mode,
    pluginKey: CERUDEN_THEMES_PLUGIN_KEY,
    pluginName: 'Ceruden Themes',
    terminal: { background, foreground: mode === 'dark' ? '#f5efe2' : '#16140f' }
  }
}

const RENAMED_TERMINAL_THEMES: PluginTerminalThemeRegistration[] = [
  makeTerminalTheme(DAYLIGHT_THEME_ID, 'Ceruden Daylight', 'light', '#fdfcfa'),
  makeTerminalTheme(NIGHT_THEME_ID, 'Ceruden Night', 'dark', '#0b0f13'),
  makeTerminalTheme(NORTH_THEME_ID, 'Ceruden North', 'dark', '#081015'),
  makeTerminalTheme(WISTERIA_THEME_ID, 'Ceruden Wisteria', 'dark', '#151529'),
  makeTerminalTheme(PAPER_THEME_ID, 'Paper', 'light', '#ffffff'),
  makeTerminalTheme(MOSS_THEME_ID, 'Moss', 'dark', '#151c19')
]

afterEach(() => {
  window.localStorage.clear()
  document.documentElement.className = ''
  vi.restoreAllMocks()
})

describe('ceruden-atmosphere', () => {
  it('exposes all 7 bundled themes plus split with 3 quick-bar swatches', () => {
    expect(ATMOSPHERES.map((item) => item.id)).toEqual([
      'daylight',
      'night',
      'split',
      'hazel',
      'north',
      'wisteria',
      'paper',
      'moss'
    ])
    expect(QUICK_ATMOSPHERES.map((item) => item.id)).toEqual(['daylight', 'night', 'split'])
    expect(new Set(ATMOSPHERES.map((item) => item.pluginThemeId)).size).toBe(7)
    expect(isAtmosphereId('wisteria')).toBe(true)
    expect(isAtmosphereId('unknown')).toBe(false)
  })

  it('resolves all 7 bundled themes, split, and explicit daylight/night plugin IDs', () => {
    expect(resolveAtmosphere({ dark: false, splitSheet: false })).toBe('daylight')
    expect(
      resolveAtmosphere({
        dark: false,
        pluginAppThemeLight: DAYLIGHT_THEME_ID,
        splitSheet: false
      })
    ).toBe('daylight')
    expect(
      resolveAtmosphere({
        dark: false,
        pluginAppThemeLight: PAPER_THEME_ID,
        splitSheet: false
      })
    ).toBe('paper')
    expect(resolveAtmosphere({ dark: true, splitSheet: false })).toBe('night')
    expect(
      resolveAtmosphere({
        dark: true,
        pluginAppThemeDark: NIGHT_THEME_ID,
        splitSheet: false
      })
    ).toBe('night')
    expect(resolveAtmosphere({ dark: true, splitSheet: true })).toBe('split')
    expect(
      resolveAtmosphere({
        dark: true,
        pluginAppThemeDark: NIGHT_THEME_ID,
        splitSheet: true
      })
    ).toBe('split')
    expect(
      resolveAtmosphere({
        dark: true,
        pluginAppThemeDark: HAZEL_THEME_ID,
        splitSheet: false
      })
    ).toBe('hazel')
    expect(
      resolveAtmosphere({
        dark: true,
        pluginAppThemeDark: NORTH_THEME_ID,
        splitSheet: false
      })
    ).toBe('north')
    expect(
      resolveAtmosphere({
        dark: true,
        pluginAppThemeDark: WISTERIA_THEME_ID,
        splitSheet: false
      })
    ).toBe('wisteria')
    expect(
      resolveAtmosphere({
        dark: true,
        pluginAppThemeDark: MOSS_THEME_ID,
        splitSheet: false
      })
    ).toBe('moss')
    expect(
      resolveAtmosphere({
        dark: true,
        pluginAppThemeDark: NORTH_THEME_ID,
        splitSheet: true
      })
    ).toBeNull()
    expect(
      resolveAtmosphere({
        dark: false,
        pluginAppThemeLight: 'plugin:other.pack/custom',
        splitSheet: false
      })
    ).toBeNull()
  })

  it('preserves system theme preference when picking an atmosphere of matching polarity', () => {
    const darkMatch = buildAtmosphereUpdate('north', {
      currentTheme: 'system',
      systemPrefersDark: true
    })
    expect('theme' in darkMatch.updates).toBe(false)
    expect(darkMatch.documentTheme).toBe('system')
    expect(darkMatch.updates.pluginAppThemeDark).toBe(NORTH_THEME_ID)

    const lightMatch = buildAtmosphereUpdate('paper', {
      currentTheme: 'system',
      systemPrefersDark: false
    })
    expect('theme' in lightMatch.updates).toBe(false)
    expect(lightMatch.documentTheme).toBe('system')
    expect(lightMatch.updates.pluginAppThemeLight).toBe(PAPER_THEME_ID)

    const crossPolarity = buildAtmosphereUpdate('daylight', {
      currentTheme: 'system',
      systemPrefersDark: true
    })
    expect(crossPolarity.updates.theme).toBe('light')
    expect(crossPolarity.documentTheme).toBe('light')
    expect(crossPolarity.updates.pluginAppThemeLight).toBeNull()
  })

  it('syncs paired terminal ANSI themes by ID even after display label renames', () => {
    const baseTerminalSettings = {
      terminalThemeDark: 'Ghostty Default Style Dark',
      terminalThemeLight: 'Builtin Tango Light',
      terminalPluginPalettes: []
    }

    const paper = buildAtmosphereUpdate('paper', {
      currentTheme: 'light',
      terminalSettings: baseTerminalSettings,
      terminalThemes: RENAMED_TERMINAL_THEMES,
      terminalThemesLoaded: true
    })
    expect(paper.updates.terminalThemeLight).toBe(PAPER_THEME_ID)
    expect(paper.updates.terminalUseSeparateLightTheme).toBe(true)
    expect(paper.updates.terminalPluginPalettes).toEqual([
      { id: PAPER_THEME_ID, colors: { background: '#ffffff', foreground: '#16140f' } }
    ])

    const moss = buildAtmosphereUpdate('moss', {
      currentTheme: 'dark',
      terminalSettings: {
        terminalThemeDark: NIGHT_THEME_ID,
        terminalThemeLight: PAPER_THEME_ID,
        terminalPluginPalettes: [
          { id: PAPER_THEME_ID, colors: { background: '#ffffff', foreground: '#16140f' } }
        ]
      },
      terminalThemes: RENAMED_TERMINAL_THEMES,
      terminalThemesLoaded: true
    })
    expect(moss.updates.terminalThemeDark).toBe(MOSS_THEME_ID)
    expect(moss.updates.terminalPluginPalettes).toEqual([
      { id: MOSS_THEME_ID, colors: { background: '#151c19', foreground: '#f5efe2' } },
      { id: PAPER_THEME_ID, colors: { background: '#ffffff', foreground: '#16140f' } }
    ])

    // Skips terminal sync when plugin is disabled or loaded without the bundled theme.
    const disabled = buildAtmosphereUpdate('wisteria', {
      terminalSettings: {
        ...baseTerminalSettings,
        disabledPlugins: [CERUDEN_THEMES_PLUGIN_KEY]
      },
      terminalThemes: RENAMED_TERMINAL_THEMES,
      terminalThemesLoaded: true
    })
    expect('terminalThemeDark' in disabled.updates).toBe(false)

    const missing = buildAtmosphereUpdate('wisteria', {
      terminalSettings: baseTerminalSettings,
      terminalThemes: [],
      terminalThemesLoaded: true
    })
    expect('terminalThemeDark' in missing.updates).toBe(false)
  })

  it('persists splitSheet and applies system preference without throwing on matchMedia absence', async () => {
    const updateSettings = vi.fn(async () => {})
    applyAtmosphere('split', updateSettings, {
      currentTheme: 'system',
      systemPrefersDark: true
    })
    expect(window.localStorage.getItem('perient.splitSheet.v1')).toBe('true')
    expect(updateSettings).toHaveBeenCalledWith({
      pluginAppThemeDark: null,
      terminalThemeDark: NIGHT_THEME_ID
    })

    updateSettings.mockClear()
    applyThemePreference('system', updateSettings)
    expect(updateSettings).toHaveBeenCalledWith({ theme: 'system' })
  })
})
