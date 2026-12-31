import { useAppStore } from '../../store'
import { warnAboutStuckCloudComputers } from './stuck-cloud-computer-notice'
import { attachHiddenVmCheckoutsToMain } from './vm-create-hidden-checkouts'

/** Mirror VM lifecycle status (suspend, resume, cleanup) so host health reads it live. */
export function registerEphemeralVmLifecycleIpcBridge(unsubs: (() => void)[]): void {
  attachHiddenVmCheckoutsToMain()
  const api = window.api?.ephemeralVm
  if (!api?.listRuntimes) {
    return
  }
  const refresh = (): void => {
    void useAppStore
      .getState()
      .refreshEphemeralVmRuntimes()
      .catch((error) => console.error('Failed to read ephemeral VM runtimes:', error))
    void api
      .listRuntimes()
      .then(warnAboutStuckCloudComputers)
      .catch(() => undefined)
  }
  if (api.onRuntimesChanged) {
    unsubs.push(api.onRuntimesChanged(refresh))
  }
  refresh()
}
