import { getAppEnvironment, hasAppEnvironment } from '../app-lifecycle/app-environment'

export function getCerudenCliCommandNameForPlatform(platform: NodeJS.Platform): string {
  return platform === 'win32' ? 'ceru.cmd' : 'ceru'
}

/** The GNOME-conflict `ceruden-ide` rename is desktop-only: SSH relays and headless Ceruden servers put plain `ceruden` on PATH. */
export function skipsLinuxCerudenCliRename(isRemote: boolean | undefined): boolean {
  if (isRemote) {
    return true
  }
  // Only a headless server publishes its own launcher; Windows ones (WSL launches) keep the rename.
  const launcher = hasAppEnvironment() ? getAppEnvironment().getCliLauncherPath?.() : null
  return launcher?.endsWith('/ceruden') ?? false
}
