import process from 'node:process'
import { CerudenRuntimeRpcServer } from '../../runtime/rpc/server/runtime-rpc'
import type { CerudenRuntimeService } from '../../runtime/ceruden-runtime'
import type { CerudendOptions } from '../serve-startup/cerudend-start-contract'
import { cerudendCandidateUncommitted } from '../host-lifecycle/cerudend-supervisor-channel'
import { resolveCerudendWebClientRoot } from '../serve-startup/cerudend-command-arguments'
import {
  clearDesktopRuntimeFallbackPort,
  cerudendWsPortOptions
} from '../serve-startup/cerudend-ws-port-policy'

const FAST_WINDOW_METADATA_OWNERSHIP_POLL_MS = 5 * 60_000

export function createCerudendRuntimeRpcServer(
  runtime: CerudenRuntimeService,
  userDataPath: string,
  options: CerudendOptions,
  bindHost: string,
  onRemoteRuntimeClientReady?: () => void,
  behindFastWindow = process.argv.includes('--behind-fast-window')
): CerudenRuntimeRpcServer {
  clearDesktopRuntimeFallbackPort(userDataPath)
  return new CerudenRuntimeRpcServer({
    runtime,
    userDataPath,
    enableWebSocket: true,
    fenceUntilCommitted: cerudendCandidateUncommitted(),
    ...(behindFastWindow
      ? { metadataOwnershipPollMs: FAST_WINDOW_METADATA_OWNERSHIP_POLL_MS }
      : {}),
    // Pin operator exposure across restarts; pairing must not silently widen a loopback bind.
    pinnedBindHost: bindHost,
    onRemoteRuntimeClientReady: onRemoteRuntimeClientReady && {
      notify: onRemoteRuntimeClientReady,
      includeForwardedPairings: Boolean(options.pairingAddress)
    },
    serveNetworkSources: {
      allowPublic: options.allowPublic === true,
      refusePublic: options.refusePublic === true,
      pairingAddress: options.pairingAddress ?? null
    },
    webClientRoot: resolveCerudendWebClientRoot(options.webClientRoot),
    ...cerudendWsPortOptions(options.port)
  })
}
