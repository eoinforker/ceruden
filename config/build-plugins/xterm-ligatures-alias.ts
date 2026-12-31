import { resolve } from 'node:path'

// Pin the browser-safe UMD entry so an unpatched package.json cannot bundle lib/addon-ligatures.mjs (which imports node:diagnostics_channel).
export const xtermLigaturesAlias = {
  '@xterm/addon-ligatures': resolve('node_modules/@xterm/addon-ligatures/lib/addon-ligatures.js')
}
