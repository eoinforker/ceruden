import { isLoopbackEndpoint } from '../../../src/shared/network/loopback-address'
import {
  getPairingOfferEndpoints,
  type PairingOffer
} from '../../../src/shared/remote-runtime/pairing/mobile-relay-pairing-offer'
import { isTailscaleEndpoint } from '../../../src/shared/remote-runtime/remote-runtime-tailscale-hint'
import type { ConnectOptions, connect } from '../transport/rpc/direct-rpc-connect'
import { isUnreachableFromPhone } from '../transport/connection/undialable-direct-endpoint'
import {
  PairingCodeRejectedError,
  racePairingCandidates,
  type PairingCandidate,
  type PairingCandidateWinner
} from './pairing-candidate-race'
import type { PairingCandidateClient } from './mobile-relay-physical-client'

/**
 * A Relay offer with nothing to advertise carries the desktop's own loopback listener, which a phone
 * cannot reach, so Relay pairs alone. A simulator on the desktop's machine can reach it, so
 * loopback is dialed once after Relay fails; link-local never answers a phone.
 * Multi-address offers dial all reachable LAN and Tailscale endpoints in priority order.
 */
export function planDirectPairingCandidate(args: {
  offer: Pick<PairingOffer, 'endpoint' | 'endpoints' | 'deviceToken' | 'publicKeyB64'>
  relayOffer: boolean
  connect: typeof connect
  options: ConnectOptions
  // Registered as soon as it dials, so dispose() closes it whatever happens next.
  track: (client: PairingCandidateClient) => void
}): { candidates: PairingCandidate[]; lastResort: (() => PairingCandidate) | null } {
  const { offer } = args
  const makeCandidate = (endpoint: string): PairingCandidate => {
    const client = args.connect(endpoint, offer.deviceToken, offer.publicKeyB64, args.options)
    args.track(client)
    return {
      path: 'direct',
      endpoint,
      routePriority: isTailscaleEndpoint(endpoint) ? 1 : 0,
      client
    }
  }
  const allEndpoints = getPairingOfferEndpoints(offer)
  const dialable: string[] = []
  let loopbackEndpoint: string | null = null
  for (const endpoint of allEndpoints) {
    if (!args.relayOffer || !isUnreachableFromPhone(endpoint)) {
      dialable.push(endpoint)
    } else if (loopbackEndpoint === null && isLoopbackEndpoint(endpoint)) {
      loopbackEndpoint = endpoint
    }
  }
  // Order LAN endpoints before Tailscale so local home Wi-Fi wins over overlay routing.
  const ordered = [
    ...dialable.filter((endpoint) => !isTailscaleEndpoint(endpoint)),
    ...dialable.filter((endpoint) => isTailscaleEndpoint(endpoint))
  ]
  return {
    candidates: ordered.map(makeCandidate),
    lastResort:
      ordered.length === 0 && loopbackEndpoint ? () => makeCandidate(loopbackEndpoint) : null
  }
}

export async function racePairingWithLastResort(
  candidates: readonly PairingCandidate[],
  lastResort: (() => PairingCandidate) | null,
  isDisposed: () => boolean
): Promise<PairingCandidateWinner> {
  try {
    return await racePairingCandidates(candidates)
  } catch (error) {
    if (!lastResort || error instanceof PairingCodeRejectedError || isDisposed()) {
      throw error
    }
    try {
      return await racePairingCandidates([lastResort()])
    } catch (lastError) {
      // A desktop that answered and refused the code says more than the unreachable route's failure.
      throw lastError instanceof PairingCodeRejectedError ? lastError : error
    }
  }
}
