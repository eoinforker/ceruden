import { setTimeout } from 'node:timers/promises'
import { app } from 'electron'
import { getProfileUserDataPath } from '../../ceruden-profiles/profile-storage-paths'
import type { CerudenRuntimeRpcServer } from '../../runtime/rpc/server/runtime-rpc'
import { installRelayHost } from '../../runtime/mobile-cloud-relay/relay-host-install'
import { publishDesktopRelayStatus } from './main-process-relay-status'
import { mainProcessState as state } from '../main-process-state'
import { isMainProcessCloudFenced } from './cloud-lifecycle'

// Loading the relay stalls the main process, so a launching window restores itself first.
const LAUNCH_SETTLE_MS = 5_000

/**
 * The desktop's or Electron `ceruden serve`'s relay, as this process's own Ceruden account, so phones
 * reach it without a direct path. Register before proxy readiness; the install waits for it.
 */
export function startMainProcessRelayService(runtimeRpc: CerudenRuntimeRpcServer): void {
  if (isMainProcessCloudFenced()) {
    return
  }
  state.core.relayHost = installRelayHost({
    runtimeRpc,
    userDataPath: getProfileUserDataPath(),
    appVersion: app.getVersion(),
    whenNetworkReady: state.isServeMode
      ? state.initialProxyApplicationReady
      : Promise.all([
          state.initialProxyApplicationReady,
          setTimeout(LAUNCH_SETTLE_MS, undefined, { ref: false })
        ]),
    isFenced: isMainProcessCloudFenced,
    onStatus: publishDesktopRelayStatus
  })
}
