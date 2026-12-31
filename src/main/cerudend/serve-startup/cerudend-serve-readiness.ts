import type { ServeReadiness } from '../../server/serve-readiness'
import type { CerudenRuntimeRpcServer } from '../../runtime/rpc/server/runtime-rpc'
import { buildServePairingReadiness } from '../../server/serve-pairing-readiness'
import type { CerudendHealth } from '../diagnostics/cerudend-health'
import type { CerudendOptions } from './cerudend-start-contract'

export async function buildCerudendServeReadiness(input: {
  options: CerudendOptions
  runtimeId: string
  rpc: Pick<CerudenRuntimeRpcServer, 'getWebSocketEndpoint' | 'createPairingOffer'>
  collectHealth: () => Promise<CerudendHealth>
}): Promise<ServeReadiness> {
  return {
    runtimeId: input.runtimeId,
    ...(await buildServePairingReadiness(input.options, input.rpc)),
    // WSL CLI reconciliation runs only in desktop launch, so no repair is pending here.
    managedWslCliReconciliation: 'settled',
    // Deployers inspect readiness health to reject hosts whose terminal daemon is unavailable.
    health: await input.collectHealth()
  }
}
