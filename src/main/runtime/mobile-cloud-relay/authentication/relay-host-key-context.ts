// Account-free relay auth: this host proves it holds its X25519 key to the relay's own token service
// (cloud/apps/relay-edge/src/host-token.ts) and uses the resulting host session as the "access
// token" the relay-token exchange expects. The host key is the identity, so the relay identity is
// derived from it and matches the claims the relay puts in its tokens (sub = host-<relayHostId>).
import { z } from 'zod'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import { mainSessionFetch } from '../../../network/main-session-fetch'
import { answerPushHostChallenge } from '../../push/push-host-proof'
import { deriveRelayHostId } from '../director/relay-http-client'
import type { RelayAuthContext, RelayAuthContextReader } from './relay-auth-identity'

export const HOST_KEY_RELAY_PROFILE_ID = 'default'
const REQUEST_DEADLINE_MS = 15_000
// Re-prove a little before the relay's session expires, so a renewal never races its expiry.
const SESSION_REUSE_MARGIN_MS = 60_000

type HostKeypair = { publicKey: Uint8Array; secretKey: Uint8Array; publicKeyB64: string }

const ChallengeSchema = lazyZodSchema(() =>
  z
    .object({
      challengeId: z.string().min(1).max(512),
      gatewayEphemeralPublicKeyB64: z.string().min(1).max(128),
      nonceB64: z.string().min(1).max(128),
      ciphertextB64: z
        .string()
        .min(1)
        .max(8 * 1024),
      expiresAt: z.number().int().positive(),
      challengeState: z.string().min(1).max(1024)
    })
    .strict()
)

const SessionSchema = lazyZodSchema(() =>
  z
    .object({
      sessionToken: z.string().min(1).max(1024),
      expiresAt: z.number().int().positive(),
      hostFingerprint: z.string().min(1).max(64)
    })
    .strict()
)

export class RelayHostKeyAuthError extends Error {
  constructor(
    readonly step: 'challenge' | 'proof' | 'session',
    readonly status?: number
  ) {
    super(`relay host-key auth failed at ${step}${status ? ` (${status})` : ''}`)
  }
}

export function hostKeyRelayIdentity(publicKey: Uint8Array): RelayAuthContext['identity'] {
  return {
    userId: `host-${deriveRelayHostId(publicKey)}`,
    profileId: HOST_KEY_RELAY_PROFILE_ID,
    organizationId: ''
  }
}

async function postJson(
  fetchImpl: typeof globalThis.fetch,
  url: string,
  body: unknown,
  step: RelayHostKeyAuthError['step']
): Promise<unknown> {
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(REQUEST_DEADLINE_MS),
    body: JSON.stringify(body)
  })
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new RelayHostKeyAuthError(step, response.status)
  }
  return response.json()
}

export type HostKeyRelayAuthReader = (() => Promise<RelayAuthContext>) & {
  /** Clears a matching cached session token; returns true only if that token had been reused from cache. */
  invalidate: (rejectedToken?: string) => boolean
}

/**
 * Reads a relay auth context for an account-free host. Never returns null: null means "signed out"
 * to the coordinator, and a host key cannot sign out. Network and proof failures throw, which the
 * coordinator treats as transient and retries.
 */
export function createHostKeyRelayAuthReader(options: {
  relayOrigin: string
  keypair: HostKeypair
  fetch?: typeof globalThis.fetch
  now?: () => number
}): HostKeyRelayAuthReader {
  const fetchImpl = options.fetch ?? mainSessionFetch
  const now = options.now ?? Date.now
  const identity = hostKeyRelayIdentity(options.keypair.publicKey)
  let cached: { token: string; expiresAt: number; reused: boolean } | null = null
  let inflight: Promise<RelayAuthContext> | null = null

  const context = (token: string): RelayAuthContext => ({
    identity,
    accessToken: token,
    relayEntitled: true
  })

  const prove = async (): Promise<RelayAuthContext> => {
    const challenge = ChallengeSchema.safeParse(
      await postJson(
        fetchImpl,
        `${options.relayOrigin}/v1/host/challenge`,
        { v: 1, hostPublicKeyB64: options.keypair.publicKeyB64 },
        'challenge'
      )
    )
    if (!challenge.success) {
      throw new RelayHostKeyAuthError('challenge', 502)
    }
    const proofB64 = answerPushHostChallenge(challenge.data, {
      gatewayOrigin: options.relayOrigin,
      hostFingerprint: deriveRelayHostId(options.keypair.publicKey),
      hostPublicKey: options.keypair.publicKey,
      hostSecretKey: options.keypair.secretKey,
      now
    })
    if (!proofB64) {
      throw new RelayHostKeyAuthError('proof')
    }
    const session = SessionSchema.safeParse(
      await postJson(
        fetchImpl,
        `${options.relayOrigin}/v1/host/session`,
        {
          v: 1,
          challengeId: challenge.data.challengeId,
          proofB64,
          challengeState: challenge.data.challengeState
        },
        'session'
      )
    )
    if (!session.success) {
      throw new RelayHostKeyAuthError('session', 502)
    }
    cached = {
      token: session.data.sessionToken,
      expiresAt: session.data.expiresAt,
      reused: false
    }
    return context(cached.token)
  }

  const read: HostKeyRelayAuthReader = Object.assign(
    async (): Promise<RelayAuthContext> => {
      if (cached && cached.expiresAt - SESSION_REUSE_MARGIN_MS > now()) {
        cached.reused = true
        return context(cached.token)
      }
      // Concurrent reads share one proof instead of each spending a challenge.
      inflight ??= prove().finally(() => {
        inflight = null
      })
      return inflight
    },
    {
      invalidate: (rejectedToken?: string): boolean => {
        if (!cached || (rejectedToken !== undefined && cached.token !== rejectedToken)) {
          return false
        }
        const wasReused = cached.reused
        cached = null
        return wasReused
      }
    }
  )

  return read
}

export function resolveRelayAuthReader(
  hostKeyRelayOrigin: string | undefined,
  keypair: HostKeypair,
  fallback: () => Promise<RelayAuthContext | null>
): RelayAuthContextReader {
  return hostKeyRelayOrigin
    ? createHostKeyRelayAuthReader({ relayOrigin: hostKeyRelayOrigin, keypair })
    : fallback
}
