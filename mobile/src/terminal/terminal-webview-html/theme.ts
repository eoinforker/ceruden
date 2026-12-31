import type { RuntimeMobileTerminalTheme } from '../../../../src/shared/remote-runtime/session-graph/runtime-mobile-session-tab-contracts'
import { paletteForScheme } from '../../theme/mobile-theme'

const TERMINAL_BG = paletteForScheme('dark').terminalBg

export const DEFAULT_TERMINAL_THEME: RuntimeMobileTerminalTheme['theme'] = {
  background: TERMINAL_BG,
  foreground: '#f4f0e6',
  cursor: '#f4f0e6',
  cursorAccent: TERMINAL_BG,
  selectionBackground: '#1f4a66',
  selectionForeground: '#fffaf0',
  black: '#1d282f',
  red: '#e07a70',
  green: '#95cc76',
  yellow: '#d8b774',
  blue: '#5fb8ea',
  magenta: '#c99ac7',
  cyan: '#82bab0',
  white: '#c6d3dd',
  brightBlack: '#7c8891',
  brightRed: '#f29a90',
  brightGreen: '#b5e48c',
  brightYellow: '#edd295',
  brightBlue: '#8ed6ff',
  brightMagenta: '#dfb7dd',
  brightCyan: '#a2d4cb',
  brightWhite: '#fffaf0'
}

export const MOBILE_TERMINAL_CARET_OPTIONS = {
  cursorBlink: false,
  cursorStyle: 'bar',
  showCursorImmediately: true,
  cursorInactiveStyle: 'block'
} as const
