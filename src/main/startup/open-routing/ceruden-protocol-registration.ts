import type { App } from 'electron'
import { argvRequestsServer } from '../serve-launch/serve-mode-argv'

const REGISTERED_PROTOCOL_SCHEMES = ['ceruden', 'cerufox', 'perient'] as const

/**
 * Registers `ceruden://`, `cerufox://` and `perient://` with Windows, which NSIS
 * installs leave unregistered; macOS reads them from Info.plist and Linux packages from the desktop
 * entry. Only packaged desktop launches register, so dev, test and serve runs never take over the
 * machine's handler.
 */
export function registerCerudenProtocolClient(
  app: Pick<App, 'isPackaged' | 'isDefaultProtocolClient' | 'setAsDefaultProtocolClient'>,
  options: { platform: NodeJS.Platform; desktopLaunch: boolean }
): boolean {
  if (
    options.platform !== 'win32' ||
    !app.isPackaged ||
    !options.desktopLaunch ||
    argvRequestsServer(process.argv)
  ) {
    return false
  }
  let registeredAny = false
  for (const scheme of REGISTERED_PROTOCOL_SCHEMES) {
    if (app.isDefaultProtocolClient(scheme)) {
      continue
    }
    try {
      if (app.setAsDefaultProtocolClient(scheme)) {
        registeredAny = true
      }
    } catch (error) {
      console.warn(`[protocol] Failed to register ${scheme}:// links:`, error)
    }
  }
  return registeredAny
}
