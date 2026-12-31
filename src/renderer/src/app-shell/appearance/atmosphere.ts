import { useSyncExternalStore } from 'react'
import { withTerminalPluginPalettes } from '@/lib/terminal/themes/terminal-plugin-palettes'
import { appStoreActions } from '@/store/actions'
import type { AppThemeSlotSelection } from '../../../../shared/plugins/appearance/plugin-appearance-settings-types'
import { pluginAppThemeSlotUpdate } from '../../../../shared/plugins/appearance/plugin-theme-settings'
import type { PluginTerminalThemeRegistration } from '../../../../shared/plugins/artifacts/plugin-terminal-theme-artifact'
import { isPluginContentSwitchedOff } from '../../../../shared/plugins/plugin-system-settings'
import type { GlobalSettings } from '../../../../shared/settings/global-settings-types'
import {
  hasTerminalColorOverrides,
  TERMINAL_COLOR_OVERRIDES_SETTING
} from '../../../../shared/terminal-themes/terminal-color-overrides'
import { applyDocumentTheme } from './document-theme'

export type AtmosphereBase = 'light' | 'dark'
export type AtmosphereId =
  | 'daylight'
  | 'night'
  | 'hazel'
  | 'split'
  | 'north'
  | 'wisteria'
  | 'paper'
  | 'moss'

export type AtmosphereOption = {
  readonly id: AtmosphereId
  readonly base: AtmosphereBase
  readonly pluginThemeId: `plugin:${string}`
  readonly appThemeSlotValue: AppThemeSlotSelection | null
  readonly terminalThemeId: `plugin:${string}`
  readonly splitSheet: boolean
  readonly quick: boolean
}

export const CERUDEN_THEMES_PLUGIN_KEY = 'perient.perient-themes'
export const DAYLIGHT_THEME_ID = 'plugin:perient.perient-themes/perient-daylight'
export const NIGHT_THEME_ID = 'plugin:perient.perient-themes/perient-night'
export const HAZEL_THEME_ID = 'plugin:perient.perient-themes/perient-hazel'
export const NORTH_THEME_ID = 'plugin:perient.perient-themes/perient-north'
export const WISTERIA_THEME_ID = 'plugin:perient.perient-themes/perient-wisteria'
export const PAPER_THEME_ID = 'plugin:perient.perient-themes/herdr-paper'
export const MOSS_THEME_ID = 'plugin:perient.perient-themes/herdr-moss'

function defineAtmosphere(
  id: AtmosphereId,
  base: AtmosphereBase,
  pluginThemeId: `plugin:${string}`,
  opts: { useBuiltInSlot?: boolean; splitSheet?: boolean; quick?: boolean } = {}
): AtmosphereOption {
  return {
    id,
    base,
    pluginThemeId,
    appThemeSlotValue: opts.useBuiltInSlot ? null : pluginThemeId,
    terminalThemeId: pluginThemeId,
    splitSheet: opts.splitSheet ?? false,
    quick: opts.quick ?? false
  }
}

// Daylight and Night leave the app-theme slot null so Ceruden keeps frosted floating/dialog surfaces;
// terminal themes still sync by plugin ID (not display title) across all seven bundled themes.
export const ATMOSPHERES: readonly AtmosphereOption[] = [
  defineAtmosphere('daylight', 'light', DAYLIGHT_THEME_ID, {
    useBuiltInSlot: true,
    quick: true
  }),
  defineAtmosphere('night', 'dark', NIGHT_THEME_ID, { useBuiltInSlot: true, quick: true }),
  defineAtmosphere('split', 'dark', NIGHT_THEME_ID, {
    useBuiltInSlot: true,
    splitSheet: true,
    quick: true
  }),
  defineAtmosphere('hazel', 'dark', HAZEL_THEME_ID),
  defineAtmosphere('north', 'dark', NORTH_THEME_ID),
  defineAtmosphere('wisteria', 'dark', WISTERIA_THEME_ID),
  defineAtmosphere('paper', 'light', PAPER_THEME_ID),
  defineAtmosphere('moss', 'dark', MOSS_THEME_ID)
]

export const QUICK_ATMOSPHERES = ATMOSPHERES.filter((option) => option.quick)

// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: ATMOSPHERES lists every AtmosphereId.
const ATMOSPHERE_BY_ID: Readonly<Record<AtmosphereId, AtmosphereOption>> = Object.fromEntries(
  ATMOSPHERES.map((option) => [option.id, option])
) as Record<AtmosphereId, AtmosphereOption>

const SPLIT_SHEET_STORAGE_KEY = 'perient.splitSheet.v1'
const SPLIT_SHEET_EVENT = 'ceruden-tools:split-sheet'

let fallbackSplitSheet = false
let storageWriteFailed = false

function readSplitSheet(): boolean {
  if (storageWriteFailed) {
    return fallbackSplitSheet
  }
  try {
    const storage = globalThis.localStorage
    if (!storage || typeof storage.getItem !== 'function') {
      return fallbackSplitSheet
    }
    fallbackSplitSheet = storage.getItem(SPLIT_SHEET_STORAGE_KEY) === 'true'
    return fallbackSplitSheet
  } catch {
    return fallbackSplitSheet
  }
}

function getServerSnapshot(): boolean {
  return false
}

function subscribeSplitSheet(listener: () => void): () => void {
  const target = globalThis.window
  if (!target || typeof target.addEventListener !== 'function') {
    return () => {}
  }
  const onCustom = (): void => listener()
  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === SPLIT_SHEET_STORAGE_KEY) {
      storageWriteFailed = false
      listener()
    }
  }
  target.addEventListener(SPLIT_SHEET_EVENT, onCustom)
  target.addEventListener('storage', onStorage)
  return () => {
    target.removeEventListener(SPLIT_SHEET_EVENT, onCustom)
    target.removeEventListener('storage', onStorage)
  }
}

export function setSplitSheet(enabled: boolean): void {
  fallbackSplitSheet = enabled
  try {
    const storage = globalThis.localStorage
    if (storage && typeof storage.setItem === 'function') {
      storage.setItem(SPLIT_SHEET_STORAGE_KEY, enabled ? 'true' : 'false')
      storageWriteFailed = false
    } else {
      storageWriteFailed = true
    }
  } catch {
    // Storage can be unavailable or full in restricted environments and tests.
    storageWriteFailed = true
  }
  const target = globalThis.window
  if (target && typeof target.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
    target.dispatchEvent(new CustomEvent(SPLIT_SHEET_EVENT, { detail: enabled }))
  }
}

export function useSplitSheet(): boolean {
  return useSyncExternalStore(subscribeSplitSheet, readSplitSheet, getServerSnapshot)
}

export function isAtmosphereId(value: string): value is AtmosphereId {
  return Object.hasOwn(ATMOSPHERE_BY_ID, value)
}

export function resolveAtmosphere(input: {
  dark: boolean
  pluginAppThemeLight?: AppThemeSlotSelection | null
  pluginAppThemeDark?: AppThemeSlotSelection | null
  splitSheet: boolean
}): AtmosphereId | null {
  if (!input.dark) {
    if (!input.pluginAppThemeLight || input.pluginAppThemeLight === DAYLIGHT_THEME_ID) {
      return 'daylight'
    }
    return input.pluginAppThemeLight === PAPER_THEME_ID ? 'paper' : null
  }
  if (!input.pluginAppThemeDark || input.pluginAppThemeDark === NIGHT_THEME_ID) {
    return input.splitSheet ? 'split' : 'night'
  }
  if (input.splitSheet) {
    return null
  }
  if (input.pluginAppThemeDark === HAZEL_THEME_ID) {
    return 'hazel'
  }
  if (input.pluginAppThemeDark === NORTH_THEME_ID) {
    return 'north'
  }
  if (input.pluginAppThemeDark === WISTERIA_THEME_ID) {
    return 'wisteria'
  }
  return input.pluginAppThemeDark === MOSS_THEME_ID ? 'moss' : null
}

type SettingsUpdater = (updates: Partial<GlobalSettings>) => void | Promise<void>

export type AtmosphereTerminalContext = Pick<
  GlobalSettings,
  'terminalThemeDark' | 'terminalThemeLight' | 'terminalPluginPalettes'
> &
  Partial<
    Pick<
      GlobalSettings,
      | 'pluginSystemEnabled'
      | 'disabledPlugins'
      | 'terminalColorOverrides'
      | 'terminalColorOverridesLight'
    >
  >

export type ApplyAtmosphereOptions = {
  currentTheme?: GlobalSettings['theme']
  systemPrefersDark?: boolean
  terminalSettings?: AtmosphereTerminalContext | null
  terminalThemes?: readonly PluginTerminalThemeRegistration[]
  terminalThemesLoaded?: boolean
  syncTerminalTheme?: boolean
}

export type AtmosphereTransition = {
  updates: Partial<GlobalSettings>
  documentTheme: GlobalSettings['theme']
  splitSheet: boolean
}

function readSystemPrefersDark(): boolean {
  return globalThis.window?.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

function syncDocumentTheme(theme: GlobalSettings['theme']): void {
  const win = globalThis.window
  if (
    globalThis.document === undefined ||
    win === undefined ||
    typeof win.requestAnimationFrame !== 'function'
  ) {
    return
  }
  if (theme === 'system' && typeof win.matchMedia !== 'function') {
    return
  }
  applyDocumentTheme(theme)
}

export function buildAtmosphereUpdate(
  atmosphere: AtmosphereId,
  options: ApplyAtmosphereOptions = {}
): AtmosphereTransition {
  const option = ATMOSPHERE_BY_ID[atmosphere]
  const targetDark = option.base === 'dark'
  // Keep `system` when the picked atmosphere matches the OS polarity; switch only when crossing polarity.
  const preserveSystem =
    options.currentTheme === 'system' &&
    (options.systemPrefersDark ?? readSystemPrefersDark()) === targetDark
  const documentTheme: GlobalSettings['theme'] = preserveSystem ? 'system' : option.base

  let updates: Partial<GlobalSettings> = {
    ...(preserveSystem ? {} : { theme: option.base }),
    ...pluginAppThemeSlotUpdate(option.base, option.appThemeSlotValue)
  }

  const shouldSyncTerminal =
    options.syncTerminalTheme !== false &&
    !isPluginContentSwitchedOff(options.terminalSettings ?? undefined, option.terminalThemeId)
  if (shouldSyncTerminal) {
    const matchedTerminal = options.terminalThemes?.find(
      (entry) => entry.id === option.terminalThemeId
    )
    if (options.terminalThemesLoaded !== true || matchedTerminal !== undefined) {
      const slot = option.base
      const terminalUpdate: Partial<GlobalSettings> =
        slot === 'light'
          ? {
              terminalThemeLight: option.terminalThemeId,
              terminalUseSeparateLightTheme: true
            }
          : { terminalThemeDark: option.terminalThemeId }
      if (options.terminalSettings && hasTerminalColorOverrides(options.terminalSettings, slot)) {
        terminalUpdate[TERMINAL_COLOR_OVERRIDES_SETTING[slot]] = undefined
      }
      updates = {
        ...updates,
        ...(options.terminalSettings && matchedTerminal && options.terminalThemes
          ? withTerminalPluginPalettes(
              options.terminalSettings,
              terminalUpdate,
              options.terminalThemes
            )
          : terminalUpdate)
      }
    }
  }

  return { updates, documentTheme, splitSheet: option.splitSheet }
}

export function applyAtmosphere(
  atmosphere: AtmosphereId,
  updateSettings: SettingsUpdater = appStoreActions.updateSettings,
  options: ApplyAtmosphereOptions = {}
): void {
  const { updates, documentTheme, splitSheet } = buildAtmosphereUpdate(atmosphere, options)
  setSplitSheet(splitSheet)
  void Promise.resolve(updateSettings(updates)).catch(() => {})
  syncDocumentTheme(documentTheme)
}

export function applyThemePreference(
  theme: GlobalSettings['theme'],
  updateSettings: SettingsUpdater = appStoreActions.updateSettings
): void {
  void Promise.resolve(updateSettings({ theme })).catch(() => {})
  syncDocumentTheme(theme)
}
