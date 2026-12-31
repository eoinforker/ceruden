import type { ProviderRelayDetachPolicy } from '../daemon/protocol/daemon-provider-relay-protocol'
import type { ProviderRelayWorkMarkers } from './provider-relay-agent-markers'
import { providerRelayRoute } from './provider-relay-route'

/** The provider's open work at detach, keyed as its markers key it. */
export type ProviderRelayOpenWork = Record<string, string[][]>

/** A shared agent handed back: its daemon's idle stop, and the lines no app needs back. */
export type ProviderRelayHandBack = { idleStopMs: number; forgettable: readonly string[] }

/** How long a kept agent may stay quiet, beside the user's own idle stop. */
export type ProviderRelayQuietBounds = { atLeastMs?: number; atMostMs?: number }

/** What the daemon's idle stop counts for a relay, with the user's current idle stop. */
export function policyFor(
  markers: ProviderRelayWorkMarkers,
  open?: ProviderRelayOpenWork | null,
  /** A shared agent no chat here uses: its own idle stop, and the lines no app needs back. */
  handBack?: ProviderRelayHandBack,
  { atLeastMs = 0, atMostMs = Infinity }: ProviderRelayQuietBounds = {}
): ProviderRelayDetachPolicy {
  const idleStopMs = handBack?.idleStopMs ?? providerRelayRoute()?.idleStopMs() ?? null
  return {
    idleStopMs: idleStopMs === null ? null : Math.max(atLeastMs, Math.min(idleStopMs, atMostMs)),
    ...(handBack ? { forgettable: [...handBack.forgettable] } : {}),
    markers: [...markers.markers],
    ...(markers.requests ? { workRequests: [...markers.requests] } : {}),
    ...(markers.quiet ? { quiet: [...markers.quiet] } : {}),
    ...(markers.startApprovals ? { startApprovals: [...markers.startApprovals] } : {}),
    ...(open ? { open } : {})
  }
}
