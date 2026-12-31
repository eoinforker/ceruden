import { BROWSER_SCREENCAST_LOCAL_STREAM_RUNTIME_CAPABILITY } from '../../../../shared/browser/runtime/browser-runtime-capabilities'
import { BrowserError } from '../../../browser/browser-error'
import type { RuntimeBrowserCommands } from '../../../runtime/browser/commands/browser-commands'
import type { RuntimeBrowserUnavailableCause } from '../../../runtime/browser/installation/runtime-browser-commands-factory'
import type { CerudendBrowserProvider } from '../cerudend-browser-provider'
import { ExternalChromiumBrowserProcess } from './external-chromium-browser-process'
import type { ExternalChromiumLaunch } from './external-chromium-browser-session'
import { findInstalledChromium } from './installed-chromium-executable'

export async function resolveInstalledChromiumProvider(
  userDataPath: string,
  environment: NodeJS.ProcessEnv,
  agentBrowserPath: string | null
): Promise<CerudendBrowserProvider | RuntimeBrowserUnavailableCause> {
  const executablePath =
    environment.CERUDEN_BROWSER_EXECUTABLE?.trim() || (await findInstalledChromium())
  if (!executablePath || !agentBrowserPath) {
    return { reason: executablePath ? 'driver_missing' : 'no_installed_browser' }
  }
  return createOnDemandChromiumProvider(
    agentBrowserPath,
    {
      executablePath,
      provider: 'chromium',
      // A stream is only as sharp as the browser's own surface, and most Mac screens are Retina.
      browserArgs: process.platform === 'darwin' ? ['--force-device-scale-factor=2'] : []
    },
    userDataPath
  )
}

/** The person's own Chrome, started by the first page opened, so a window that never browses pays nothing. */
function createOnDemandChromiumProvider(
  agentBrowserPath: string,
  launch: ExternalChromiumLaunch,
  userDataPath: string
): CerudendBrowserProvider {
  const browser = new ExternalChromiumBrowserProcess(agentBrowserPath, launch, userDataPath)
  let starting: Promise<void> | null = null
  let stopped = false
  const start = (): Promise<void> => {
    if (stopped) {
      return Promise.reject(new BrowserError('browser_error', 'The browser is closing.'))
    }
    // A failed start is tried again by the next command.
    starting ??= browser.start().catch(async (error: unknown) => {
      starting = null
      await browser.stop().catch(() => {})
      throw error
    })
    return starting
  }
  return {
    kind: 'chromium',
    supportsEngineCapability: (capability) =>
      capability === BROWSER_SCREENCAST_LOCAL_STREAM_RUNTIME_CAPABILITY,
    factory: (host) => {
      const commands = browser.createCommands(host)
      const target: RuntimeBrowserCommands = Object.create(null)
      return new Proxy(target, {
        has: (_target, property) => typeof property === 'string' && property !== 'then',
        get: (_target, property) => {
          if (property === 'then' || typeof property !== 'string') {
            return undefined
          }
          return async (...args: unknown[]) => {
            if (!starting && property === 'browserTabList') {
              return { tabs: [] }
            }
            if (!starting && property === 'browserTabClose') {
              return { closed: false }
            }
            await start()
            const command: unknown = Reflect.get(commands, property)
            return typeof command === 'function' ? command(...args) : undefined
          }
        }
      })
    },
    isAvailable: () => !stopped,
    stop: async () => {
      stopped = true
      if (starting) {
        await starting.catch(() => {})
        await browser.stop()
      }
    }
  }
}
