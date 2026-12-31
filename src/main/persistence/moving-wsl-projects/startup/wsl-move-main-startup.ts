/** Main's move startup: the `browser-cookies` store runs on main's own browser sessions. */
import type { Store } from '../../loading-store/store'
import { productionWslMoveBrowserCookieCopyDependencies } from './wsl-move-main-registration'
import { startWslMoveStartup } from './wsl-move-startup'

export function startWslMoveStartupInMain(userDataPath: string, store: Store): Promise<void> {
  return startWslMoveStartup(
    userDataPath,
    store,
    productionWslMoveBrowserCookieCopyDependencies(userDataPath)
  )
}
