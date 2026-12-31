import { expect, it } from 'vitest'
import { getDefaultSettings } from '../../../shared/ceruden-profiles/constants'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import { migrateTerminalDarkThemeDefault } from './terminal-theme-default-migration'

it('moves the inherited dark terminal theme to Night once, then keeps whatever is picked', () => {
  const old: GlobalSettings = {
    ...getDefaultSettings('/home/me'),
    terminalThemeDark: 'Ghostty Default Style Dark'
  }
  const unstamped = { ...old, terminalThemeDarkDefaultedToNight: undefined }
  expect(migrateTerminalDarkThemeDefault(unstamped).terminalThemeDark).toBe('Ceruden Night')
  expect(
    migrateTerminalDarkThemeDefault({ ...unstamped, terminalThemeDark: 'Dracula' })
      .terminalThemeDark
  ).toBe('Dracula')
  expect(migrateTerminalDarkThemeDefault(old).terminalThemeDark).toBe('Ghostty Default Style Dark')
})
