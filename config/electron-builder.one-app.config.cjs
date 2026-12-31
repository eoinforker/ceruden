// Ceruden as people get it: one app that opens in its fast window. The config this extends packs the full app alone.
//   CERUDEN_CHAT_WINDOW=<release build> pnpm exec electron-builder --config config/electron-builder.one-app.config.cjs --publish never
const { join, resolve } = require('node:path')
const { LinuxTargetHelper } = require('app-builder-lib/out/targets/LinuxTargetHelper')
const base = require('./electron-builder.config.cjs')

const binary = process.env.CERUDEN_CHAT_WINDOW
if (!binary) {
  throw new Error('Name the built fast window in CERUDEN_CHAT_WINDOW')
}

// The builder lets nobody name another program for the menu. The window hands links on to the full app.
const describe = LinuxTargetHelper.prototype.computeDesktopEntry
LinuxTargetHelper.prototype.computeDesktopEntry = async function (options, exec, extra) {
  const entry = await describe.call(this, options, exec, extra)
  const line = /^(Exec=\/opt\/[^/\n]+\/)ceruden-ide( %U)$/m
  // An AppImage's entry names its launcher, which chooses by itself.
  if (!exec && !line.test(entry)) {
    throw new Error('The menu entry changed; it cannot open the fast window')
  }
  return entry.replace(line, '$1ceruden-chat-window$2')
}

module.exports = {
  ...base,
  nsis: { ...base.nsis, include: resolve(__dirname, 'nsis', 'ceruden-one-app.nsh') },
  afterPack: async (context) => {
    await base.afterPack(context)
    if (context.electronPlatformName === 'darwin') {
      const { putWindowInMacApp } = await import('./scripts/chat-window/put-window-in-mac-app.mjs')
      // Before the builder signs the whole bundle.
      return putWindowInMacApp({
        app: join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`),
        binary
      })
    }
    const { putWindowInApp } = await import('./scripts/chat-window/put-window-in-app.mjs')
    const windows = context.electronPlatformName === 'win32'
    putWindowInApp({ folder: context.appOutDir, binary, windows })
  }
}
