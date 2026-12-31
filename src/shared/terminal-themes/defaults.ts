import type { TerminalThemeMap } from './types'

export const DEFAULT_TERMINAL_THEMES: TerminalThemeMap = {
  // Same palette as the bundled Night theme, so a fresh terminal matches the app around it.
  'Ceruden Night': {
    foreground: '#f4f0e6',
    background: '#0b0f13',
    cursor: '#f4f0e6',
    cursorAccent: '#0b0f13',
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
  },

  // Most colors come from Ghostty. Ceruden raises dark selection contrast because Ghostty's
  // original #3e4451 blends into Codex-style gray instruction blocks.
  'Ghostty Default Style Dark': {
    background: '#282c34',
    foreground: '#ffffff',
    cursor: '#ffffff',
    cursorAccent: '#282c34',
    selectionBackground: '#5a7898',
    selectionForeground: '#ffffff',
    black: '#1d1f21',
    red: '#cc6666',
    green: '#b5bd68',
    yellow: '#f0c674',
    blue: '#81a2be',
    magenta: '#b294bb',
    cyan: '#8abeb7',
    white: '#c5c8c6',
    brightBlack: '#666666',
    brightRed: '#d54e53',
    brightGreen: '#b9ca4a',
    brightYellow: '#e7c547',
    brightBlue: '#7aa6da',
    brightMagenta: '#c397d8',
    brightCyan: '#70c0b1',
    brightWhite: '#eaeaea'
  },

  // Same palette as the bundled Daylight theme, on the app's own light canvas.
  'Ceruden Daylight': {
    foreground: '#16140f',
    background: '#fdfcfa',
    cursor: '#0a6496',
    cursorAccent: '#fdfcfa',
    selectionBackground: '#cfe3ee',
    selectionForeground: '#16140f',
    black: '#16140f',
    red: '#a82920',
    green: '#13683f',
    yellow: '#855008',
    blue: '#1a5c8a',
    magenta: '#6b469c',
    cyan: '#0e6668',
    white: '#5f594d',
    brightBlack: '#6e685c',
    brightRed: '#c2362b',
    brightGreen: '#19804e',
    brightYellow: '#9e620a',
    brightBlue: '#2270a6',
    brightMagenta: '#7e55b5',
    brightCyan: '#147d80',
    brightWhite: '#14120e'
  },

  'Builtin Tango Light': {
    background: '#ffffff',
    foreground: '#2e3434',
    cursor: '#2e3434',
    cursorAccent: '#ffffff',
    selectionBackground: '#accef7',
    selectionForeground: '#2e3434',
    black: '#2e3436',
    red: '#cc0000',
    green: '#4e9a06',
    // Why: Claude-style previews use ANSI accent colors for readable text,
    // so the light theme cannot keep Tango's near-white legacy values.
    yellow: '#8e7700',
    blue: '#3465a4',
    magenta: '#75507b',
    cyan: '#05727e',
    white: '#6a6a6a',
    brightBlack: '#555753',
    brightRed: '#ef2929',
    brightGreen: '#1b7a1b',
    brightYellow: '#6d5a00',
    brightBlue: '#204a87',
    brightMagenta: '#ad7fa8',
    brightCyan: '#034b50',
    brightWhite: '#3d3d3d'
  }
}
