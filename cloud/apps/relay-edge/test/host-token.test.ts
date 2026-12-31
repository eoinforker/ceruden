import { generateKeyPairSync } from 'node:crypto'
import { describe, expect, it } from 'vitest'
import nacl from 'tweetnacl'
// The shipped desktop answerer, so this proves the two sides interoperate, not just a test double.
import { answerPushHostChallenge } from '../../../../src/main/runtime/push/push-host-proof'
import { deriveRelayHostId, handleHostToken, HOST_TOKEN_PATHS } from '../src/host-token'
import { verifyRelayJwt } from '../src/jwt'
import type { Env } from '../src/env'

const ORIGIN = 'https://relay-director.example.test'

function makeEnv(): Env {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' })
  return {
    RELAY_JWT_AUDIENCE: 'ceruden-relay',
    RELAY_AUTH_ISSUER: 'ceruden-relay',
    PING_INTERVAL_MS: '30000',
    SILENCE_TIMEOUT_MS: '75000',
    ORPHAN_GRACE_MS: '30000',
    HOST_TOKEN_SECRET: 'x'.repeat(48),
    RELAY_TOKEN_SIGNING_JWK: JSON.stringify(privateKey.export({ format: 'jwk' }))
  } as unknown as Env
}

function host() {
  const pair = nacl.box.keyPair()
  return { ...pair, publicKeyB64: Buffer.from(pair.publicKey).toString('base64') }
}

async function call(env: Env, path: string, body: unknown, headers: Record<string, string> = {}, origin = ORIGIN) {
  const request = new Request(`${origin}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) })
  const response = await handleHostToken(request, path, env, { origin })
  const text = await response.text()
  return { status: response.status, body: (text ? JSON.parse(text) : {}) as Record<string, unknown> }
}

async function signIn(env: Env, h: ReturnType<typeof host>, origin = ORIGIN) {
  const challenge = await call(env, HOST_TOKEN_PATHS.challenge, { v: 1, hostPublicKeyB64: h.publicKeyB64 }, {}, origin)
  expect(challenge.status).toBe(200)
  const c = challenge.body as { challengeId: string; gatewayEphemeralPublicKeyB64: string; nonceB64: string; ciphertextB64: string; expiresAt: number; challengeState: string }
  const proofB64 = answerPushHostChallenge(c, {
    gatewayOrigin: ORIGIN,
    hostFingerprint: deriveRelayHostId(h.publicKey),
    hostPublicKey: h.publicKey,
    hostSecretKey: h.secretKey
  })
  return { c, proofB64 }
}

describe('account-free host tokens', () => {
  it('mints a relay token the Worker itself accepts, after a valid host-key proof', async () => {
    const env = makeEnv()
    const h = host()
    const { c, proofB64 } = await signIn(env, h)
    expect(proofB64).toBeTruthy()
    const session = await call(env, HOST_TOKEN_PATHS.session, { v: 1, challengeId: c.challengeId, proofB64, challengeState: c.challengeState })
    expect(session.status).toBe(200)
    const relayHostId = deriveRelayHostId(h.publicKey)
    expect(session.body.hostFingerprint).toBe(relayHostId)
    const token = await call(env, HOST_TOKEN_PATHS.relayToken, { relayHostId, hostPublicKeyB64: h.publicKeyB64 }, { authorization: `Bearer ${session.body.sessionToken}` })
    expect(token.status).toBe(200)
    expect(Object.keys(token.body).sort()).toEqual(['expiresAt', 'relayToken'])
    const verified = await verifyRelayJwt(env, String(token.body.relayToken))
    expect(verified).toMatchObject({ ok: true, claims: { userId: `host-${relayHostId}`, profileId: 'default', relayHostId } })
  })

  it('refuses a wrong proof', async () => {
    const env = makeEnv()
    const h = host()
    const { c } = await signIn(env, h)
    const session = await call(env, HOST_TOKEN_PATHS.session, { v: 1, challengeId: c.challengeId, proofB64: Buffer.alloc(32, 7).toString('base64'), challengeState: c.challengeState })
    expect(session.status).toBe(401)
  })

  it('refuses tampered challenge state and a mismatched challenge id', async () => {
    const env = makeEnv()
    const h = host()
    const { c, proofB64 } = await signIn(env, h)
    const raw = Buffer.from(c.challengeState, 'base64url')
    raw.writeUInt8((raw.at(-1) ?? 0) ^ 0xff, raw.length - 1)
    const flipped = raw.toString('base64url')
    expect((await call(env, HOST_TOKEN_PATHS.session, { v: 1, challengeId: c.challengeId, proofB64, challengeState: flipped })).status).toBe(401)
    const other = await signIn(env, h)
    expect((await call(env, HOST_TOKEN_PATHS.session, { v: 1, challengeId: other.c.challengeId, proofB64, challengeState: c.challengeState })).status).toBe(401)
  })

  it('refuses an expired challenge', async () => {
    const env = makeEnv()
    const h = host()
    const { c, proofB64 } = await signIn(env, h)
    const late = new Request(`${ORIGIN}${HOST_TOKEN_PATHS.session}`, { method: 'POST', body: JSON.stringify({ v: 1, challengeId: c.challengeId, proofB64, challengeState: c.challengeState }) })
    const response = await handleHostToken(late, HOST_TOKEN_PATHS.session, env, { origin: ORIGIN, now: () => c.expiresAt + 1 })
    expect(response.status).toBe(401)
  })

  it('a challenge from another origin cannot be answered for this one', async () => {
    const env = makeEnv()
    const h = host()
    const { proofB64 } = await signIn(env, h, 'https://elsewhere.example.test')
    // The desktop checks the origin bound in the transcript and declines to answer.
    expect(proofB64).toBeNull()
  })

  it('will not mint a token for a different host key than the session proved', async () => {
    const env = makeEnv()
    const h = host()
    const other = host()
    const { c, proofB64 } = await signIn(env, h)
    const session = await call(env, HOST_TOKEN_PATHS.session, { v: 1, challengeId: c.challengeId, proofB64, challengeState: c.challengeState })
    const token = await call(
      env,
      HOST_TOKEN_PATHS.relayToken,
      { relayHostId: deriveRelayHostId(other.publicKey), hostPublicKeyB64: other.publicKeyB64 },
      { authorization: `Bearer ${session.body.sessionToken}` }
    )
    expect(token.status).toBe(403)
  })

  it('refuses a forged session token', async () => {
    const env = makeEnv()
    const h = host()
    const forged = `${Buffer.from(JSON.stringify({ pub: h.publicKeyB64, exp: Date.now() + 60_000 })).toString('base64url')}.${Buffer.alloc(32).toString('base64url')}`
    const token = await call(env, HOST_TOKEN_PATHS.relayToken, { relayHostId: deriveRelayHostId(h.publicKey), hostPublicKeyB64: h.publicKeyB64 }, { authorization: `Bearer ${forged}` })
    expect(token.status).toBe(401)
  })

  it('stays off without its secrets', async () => {
    const env = { ...makeEnv(), HOST_TOKEN_SECRET: undefined } as Env
    expect((await call(env, HOST_TOKEN_PATHS.challenge, { v: 1, hostPublicKeyB64: host().publicKeyB64 })).status).toBe(404)
  })

  it('rejects oversized POST payloads with 413', async () => {
    const env = makeEnv()
    const huge = new Request(`${ORIGIN}${HOST_TOKEN_PATHS.challenge}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ v: 1, hostPublicKeyB64: 'x'.repeat(8 * 1024) })
    })
    const response = await handleHostToken(huge, HOST_TOKEN_PATHS.challenge, env, { origin: ORIGIN })
    expect(response.status).toBe(413)
  })
})
