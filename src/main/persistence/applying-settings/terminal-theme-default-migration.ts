import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import { DEFAULT_TERMINAL_THEME_DARK } from '../../../shared/terminal-themes/terminal-theme-defaults'

const FIRST_DARK_TERMINAL_THEME = 'Ghostty Default Style Dark'

/** Moves a profile off the first dark default once; picking that theme again afterwards sticks. */
export function migrateTerminalDarkThemeDefault(
  settings: GlobalSettings | undefined
): Pick<GlobalSettings, 'terminalThemeDark' | 'terminalThemeDarkDefaultedToNight'> {
  const current = settings?.terminalThemeDark ?? DEFAULT_TERMINAL_THEME_DARK
  const inherited =
    settings?.terminalThemeDarkDefaultedToNight !== true && current === FIRST_DARK_TERMINAL_THEME
  return {
    terminalThemeDark: inherited ? DEFAULT_TERMINAL_THEME_DARK : current,
    terminalThemeDarkDefaultedToNight: true
  }
}
