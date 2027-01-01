import { createHash, randomBytes } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import {
  buildPushChallengeFixture,
  createPushHostKeypair
} from '../../push/push-host-challenge-fixtures'
import { deriveRelayHostId } from '../director/relay-http-client'
import {
  createHostKeyRelayAuthReader,
  hostKeyRelayIdentity,
  RelayHostKeyAuthError
} from './relay-host-key-context'

const ORIGIN = 'https://relay-director.example.test'
const FIXED_NOW = 1_700_000_000_000

// A minimal relay token service: issues a real sealed challenge and checks the ack.
function fakeRelay(options: { origin?: string; sessionStatus?: number; now?: number } = {}) {
  const now = options.now ?? FIXED_NOW
  const calls: string[] = []
  let expected: { challengeId: string; proof: string } | null = null
  const fetchImpl: typeof globalThis.fetch = async (input, init) => {
    const url = String(input)
    calls.push(new URL(url).pathname)
    const body = JSON.parse(String(init?.body))
    if (url.endsWith('/v1/host/challenge')) {
      const hostPublicKey = new Uint8Array(Buffer.from(body.hostPublicKeyB64, 'base64'))
      const challengeId = randomBytes(8).toString('hex')
      const fixture = buildPushChallengeFixture({
        hostKeypair: {
          publicKey: hostPublicKey,
          secretKey: new Uint8Array(32),
          publicKeyB64: body.hostPublicKeyB64
        },
        gatewayOrigin: options.origin ?? ORIGIN,
        hostFingerprint: deriveRelayHostId(hostPublicKey),
        issuedAt: now,
        challengeId
      })
      expected = {
        challengeId,
        proof: fixture.proof
      }
      return Response.json({
        ...fixture.challenge,
        challengeState: 'sealed'
      })
    }
    if (url.endsWith('/v1/host/session')) {
      if (options.sessionStatus) {
        return new Response(null, { status: options.sessionStatus })
      }
      const ok =
        expected !== null &&
        expected.challengeId === body.challengeId &&
        body.proofB64 === expected.proof &&
        body.challengeState === 'sealed'
      if (!ok) {
        return new Response(null, { status: 401 })
      }
      return Response.json({
        sessionToken: `session-${calls.length}`,
        expiresAt: now + 10 * 60_000,
        hostFingerprint: createHash('sha256').digest('base64url').slice(0, 16)
      })
    }
    return new Response(null, { status: 404 })
  }
  return { fetchImpl, calls }
}

describe('account-free relay auth', () => {
  it('proves the host key and returns an entitled context keyed to the host', async () => {
    const pair = createPushHostKeypair()
    const relay = fakeRelay()
    const read = createHostKeyRelayAuthReader({
      relayOrigin: ORIGIN,
      keypair: pair,
      fetch: relay.fetchImpl,
      now: () => FIXED_NOW
    })
    const context = await read()
    expect(context.relayEntitled).toBe(true)
    expect(context.accessToken).toMatch(/^session-/)
    expect(context.identity).toEqual({
      userId: `host-${deriveRelayHostId(pair.publicKey)}`,
      profileId: 'default',
      organizationId: ''
    })
    expect(hostKeyRelayIdentity(pair.publicKey)).toEqual(context.identity)
  })

  it('reuses a live session and shares one proof between concurrent reads', async () => {
    const relay = fakeRelay()
    const read = createHostKeyRelayAuthReader({
      relayOrigin: ORIGIN,
      keypair: createPushHostKeypair(),
      fetch: relay.fetchImpl,
      now: () => FIXED_NOW
    })
    const [a, b] = await Promise.all([read(), read()])
    await read()
    expect(a.accessToken).toBe(b.accessToken)
    expect(relay.calls).toEqual(['/v1/host/challenge', '/v1/host/session'])
  })

  it('refuses to answer a challenge bound to another origin', async () => {
    const relay = fakeRelay({ origin: 'https://elsewhere.example.test' })
    const read = createHostKeyRelayAuthReader({
      relayOrigin: ORIGIN,
      keypair: createPushHostKeypair(),
      fetch: relay.fetchImpl,
      now: () => FIXED_NOW
    })
    await expect(read()).rejects.toMatchObject({ step: 'proof' })
    expect(relay.calls).toEqual(['/v1/host/challenge'])
  })

  it('throws (never null) when the relay refuses, so the coordinator retries', async () => {
    const relay = fakeRelay({ sessionStatus: 503 })
    const read = createHostKeyRelayAuthReader({
      relayOrigin: ORIGIN,
      keypair: createPushHostKeypair(),
      fetch: relay.fetchImpl,
      now: () => FIXED_NOW
    })
    await expect(read()).rejects.toBeInstanceOf(RelayHostKeyAuthError)
  })

  it('invalidates a reused cached session so a 401 triggers one fresh proof without looping', async () => {
    const relay = fakeRelay()
    const read = createHostKeyRelayAuthReader({
      relayOrigin: ORIGIN,
      keypair: createPushHostKeypair(),
      fetch: relay.fetchImpl,
      now: () => FIXED_NOW
    })
    const fresh = await read()
    expect(read.invalidate('other-token')).toBe(false)
    // Freshly proved token clears cache but returns false so an immediate 401 cannot loop.
    expect(read.invalidate(fresh.accessToken)).toBe(false)

    const second = await read()
    const reused = await read()
    expect(reused.accessToken).toBe(second.accessToken)
    expect(read.invalidate(reused.accessToken)).toBe(true)

    const recovered = await read()
    expect(recovered.accessToken).not.toBe(second.accessToken)
  })
})
