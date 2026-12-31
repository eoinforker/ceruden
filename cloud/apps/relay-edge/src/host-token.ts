// Account-free relay tokens: a desktop proves it holds its X25519 host key and receives a relay JWT
// for the relayHostId derived from that key. No user account is involved; the host key is the
// identity. Three routes, served on any hostname this Worker answers:
//   POST /v1/host/challenge              { v: 1, hostPublicKeyB64 }        -> sealed challenge
//   POST /v1/host/session                { v: 1, challengeId, proofB64 }   -> host session token
//   POST /v1/desktop/auth/relay-token    Bearer <session>, { relayHostId, hostPublicKeyB64 } -> relay JWT
// plus GET /.well-known/jwks.json for the public half of the token signing key.
//
// The challenge reuses the push gateway's transcript and envelope (packages/push-contract), bound
// to this Worker's origin, so the desktop answers it with the same tested code. A proof made for
// the push gateway cannot be replayed here because the origin is part of the signed transcript.
//
// State: none. The challenge handle, host key, expiry and a digest of the expected ack travel back
// to the desktop as challengeState, sealed with AES-GCM under HOST_TOKEN_SECRET; session tokens
// are HMAC-signed. A challenge can be answered more than once
// within its 10 s window, but every answer only yields a token for the same host key, and the
// control channel separately requires a live host-key proof (host-relay-handshake.ts) before a
// token is of any use. Without the host's secret key a token opens nothing.
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { SignJWT, exportJWK, importJWK, type JWK } from 'jose'
import nacl from 'tweetnacl'
import { z } from 'zod'
import {
  buildPushHostChallengePlaintext,
  buildPushHostProofMacInput,
  buildPushHostProofTranscript
} from '../../../packages/push-contract/src/push-host-proof-transcript'
import type { Env } from './env'
import { readJson, TOO_LARGE } from './director'
import type { Ingress } from './ingress'
import { readBearer } from './jwt'
import { HOST_PRINCIPAL_PREFIX } from './host-usage'
import { metric, requestPlace } from './metrics'
import { sourceKey } from './preauth'

export const HOST_TOKEN_PATHS = {
  challenge: '/v1/host/challenge',
  session: '/v1/host/session',
  relayToken: '/v1/desktop/auth/relay-token',
  jwks: '/.well-known/jwks.json'
} as const

const CHALLENGE_TTL_MS = 10_000
const SESSION_TTL_MS = 10 * 60_000
const RELAY_TOKEN_TTL_MS = 60 * 60_000
const BODY_MAX = 4 * 1024
const KEY_ID = 'host-token-1'
// sub/prof for account-free hosts: the host is its own principal and has one default profile.
const DEFAULT_PROFILE = 'default'

export function hostTokensEnabled(env: Env): boolean {
  return Boolean(env.HOST_TOKEN_SECRET && env.HOST_TOKEN_SECRET.length >= 32 && env.RELAY_TOKEN_SIGNING_JWK)
}

export function isHostTokenPath(path: string): boolean {
  return (Object.values(HOST_TOKEN_PATHS) as string[]).includes(path)
}

// Same derivation as the desktop's deriveRelayHostId and the push gateway's host fingerprint.
export function deriveRelayHostId(publicKey: Uint8Array): string {
  return createHash('sha256').update(publicKey).digest('base64url').slice(0, 16)
}

function decodeKey(b64: string): Uint8Array | null {
  if (!/^[A-Za-z0-9+/]{43}=$/.test(b64)) { return null }
  const bytes = new Uint8Array(Buffer.from(b64, 'base64'))
  return bytes.byteLength === 32 && Buffer.from(bytes).toString('base64') === b64 ? bytes : null
}

function subkey(env: Env, label: string): Buffer {
  return createHmac('sha256', env.HOST_TOKEN_SECRET ?? '').update(label).digest()
}

function equal(a: Uint8Array, b: Uint8Array): boolean {
  return a.byteLength === b.byteLength && timingSafeEqual(a, b)
}

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
}

function fail(status: number, error: string, retryAfter?: number): Response {
  const response = json(status, { error })
  if (retryAfter !== undefined) { response.headers.set('retry-after', String(retryAfter)) }
  return response
}

async function readBody(request: Request): Promise<unknown> {
  if (request.method !== 'POST') { return undefined }
  return readJson(request, BODY_MAX)
}

// ---- sealed challenge state -------------------------------------------------------------------

type ChallengeState = { handle: string; pub: string; exp: number; mac: string }

function sealState(env: Env, state: ChallengeState): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', subkey(env, 'challenge-seal/v1'), iv)
  const body = Buffer.concat([cipher.update(JSON.stringify(state), 'utf8'), cipher.final()])
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url')
}

function openState(env: Env, sealed: string): ChallengeState | null {
  try {
    const raw = Buffer.from(sealed, 'base64url')
    if (raw.byteLength < 29 || raw.toString('base64url') !== sealed) { return null }
    const decipher = createDecipheriv('aes-256-gcm', subkey(env, 'challenge-seal/v1'), raw.subarray(0, 12))
    decipher.setAuthTag(raw.subarray(12, 28))
    const text = Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
    return z.object({ handle: z.string(), pub: z.string(), exp: z.number(), mac: z.string() }).parse(JSON.parse(text))
  } catch {
    return null
  }
}

// ---- session tokens ---------------------------------------------------------------------------

function signSession(env: Env, pub: string, exp: number): string {
  const payload = Buffer.from(JSON.stringify({ pub, exp })).toString('base64url')
  const mac = createHmac('sha256', subkey(env, 'host-session/v1')).update(payload).digest('base64url')
  return `${payload}.${mac}`
}

function verifySession(env: Env, token: string, now: number): { pub: string } | null {
  const [payload, mac, extra] = token.split('.')
  if (!payload || !mac || extra !== undefined) { return null }
  const expected = createHmac('sha256', subkey(env, 'host-session/v1')).update(payload).digest()
  const given = Buffer.from(mac, 'base64url')
  if (!equal(expected, given)) { return null }
  try {
    const parsed = z.object({ pub: z.string(), exp: z.number() }).parse(JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')))
    return parsed.exp > now ? { pub: parsed.pub } : null
  } catch {
    return null
  }
}

// ---- token signing key ------------------------------------------------------------------------

type SigningKey = { privateKey: CryptoKey; publicJwk: JWK }
const signingKeys = new Map<string, Promise<SigningKey>>()

function signingKey(env: Env): Promise<SigningKey> {
  const source = env.RELAY_TOKEN_SIGNING_JWK ?? ''
  let key = signingKeys.get(source)
  if (!key) {
    key = (async () => {
      const jwk = JSON.parse(source) as JWK
      const privateKey = (await importJWK({ ...jwk, alg: 'ES256' }, 'ES256', { extractable: true })) as CryptoKey
      const exported = await exportJWK(privateKey)
      const publicJwk: JWK = { kty: exported.kty, crv: exported.crv, x: exported.x, y: exported.y, alg: 'ES256', use: 'sig', kid: KEY_ID }
      return { privateKey, publicJwk }
    })()
    signingKeys.set(source, key)
  }
  return key
}

/** Public key set for verifying tokens this Worker mints (jwt.ts reads it when no JWKS URL is set). */
export async function hostTokenJwks(env: Env): Promise<{ keys: JWK[] }> {
  return { keys: [(await signingKey(env)).publicJwk] }
}

// ---- routes -----------------------------------------------------------------------------------

const ChallengeBody = z.object({ v: z.literal(1), hostPublicKeyB64: z.string().max(64) }).strict()
const SessionBody = z.object({ v: z.literal(1), challengeId: z.string().min(1).max(512), proofB64: z.string().max(64) }).strict()
const RelayTokenBody = z.object({ relayHostId: z.string().length(16), hostPublicKeyB64: z.string().max(64) }).strict()

export type HostTokenContext = { origin: string; ingress?: Ingress | null; now?: () => number }

export async function handleHostToken(request: Request, path: string, env: Env, ctx: HostTokenContext): Promise<Response> {
  if (!hostTokensEnabled(env)) { return new Response(null, { status: 404 }) }
  const now = (ctx.now ?? Date.now)()
  if (path === HOST_TOKEN_PATHS.jwks) {
    if (request.method !== 'GET' && request.method !== 'HEAD') { return new Response(null, { status: 405 }) }
    return json(200, await hostTokenJwks(env))
  }
  if (request.method !== 'POST') { return new Response(null, { status: 405 }) }
  if (env.PREAUTH_LIMITER) {
    try {
      const { success } = await env.PREAUTH_LIMITER.limit({ key: `host-token:${sourceKey(request, ctx.ingress)}` })
      if (!success) {
        metric(env, 'preauth_limited', 1, 'host-token', [], '', requestPlace(request, ctx.ingress))
        return fail(429, 'rate_limited', 60)
      }
    } catch { /* fails open, as admitPreAuth */ }
  }
  const raw = await readBody(request)
  if (raw === TOO_LARGE) { return fail(413, 'request_too_large') }
  if (path === HOST_TOKEN_PATHS.challenge) { return issueChallenge(env, ctx.origin, raw, now) }
  if (path === HOST_TOKEN_PATHS.session) { return openSession(env, raw, now) }
  if (path === HOST_TOKEN_PATHS.relayToken) { return mintRelayToken(env, request, raw, now) }
  return new Response(null, { status: 404 })
}

function issueChallenge(env: Env, origin: string, raw: unknown, now: number): Response {
  const body = ChallengeBody.safeParse(raw)
  const hostPublicKey = body.success ? decodeKey(body.data.hostPublicKeyB64) : null
  if (!body.success || !hostPublicKey) { return fail(400, 'invalid_request') }
  const ephemeral = nacl.box.keyPair()
  const challengeNonce = new Uint8Array(randomBytes(nacl.box.nonceLength))
  const challengeSecret = new Uint8Array(randomBytes(32))
  const expiresAt = now + CHALLENGE_TTL_MS
  // challengeId must be known before the transcript is built, and it carries the sealed state, so
  // the transcript binds a random handle and the sealed state rides alongside it in the same id.
  const handle = randomBytes(16).toString('base64url')
  const transcript = buildPushHostProofTranscript({
    gatewayOrigin: origin,
    gatewayEphemeralPublicKey: ephemeral.publicKey,
    challengeNonce,
    challengeId: handle,
    issuedAt: now,
    expiresAt,
    hostFingerprint: deriveRelayHostId(hostPublicKey),
    hostPublicKey
  })
  const expectedProof = createHmac('sha256', challengeSecret).update(buildPushHostProofMacInput(transcript)).digest()
  const ciphertext = nacl.box(buildPushHostChallengePlaintext(transcript, challengeSecret), challengeNonce, hostPublicKey, ephemeral.secretKey)
  // Only a digest of the expected ack is sealed, never the secret: opening the state cannot forge a proof.
  const sealed = sealState(env, {
    handle,
    pub: body.data.hostPublicKeyB64,
    exp: expiresAt,
    mac: createHash('sha256').update(expectedProof).digest('base64url')
  })
  return json(200, {
    // The desktop echoes challengeId back and checks the transcript's challengeId against it, so
    // the id it sees must equal the handle bound into the transcript.
    challengeId: handle,
    gatewayEphemeralPublicKeyB64: Buffer.from(ephemeral.publicKey).toString('base64'),
    nonceB64: Buffer.from(challengeNonce).toString('base64'),
    ciphertextB64: Buffer.from(ciphertext).toString('base64'),
    expiresAt,
    // Not part of the push schema; the desktop's relay client reads it and returns it as challengeState.
    challengeState: sealed
  })
}

const SessionBodyWithState = SessionBody.extend({ challengeState: z.string().min(1).max(1024) }).strict()

function openSession(env: Env, raw: unknown, now: number): Response {
  const body = SessionBodyWithState.safeParse(raw)
  if (!body.success) { return fail(400, 'invalid_request') }
  const state = openState(env, body.data.challengeState)
  if (!state || state.handle !== body.data.challengeId) { return fail(401, 'unknown_challenge') }
  if (now > state.exp) { return fail(401, 'expired') }
  const proof = Buffer.from(body.data.proofB64, 'base64')
  if (proof.byteLength !== 32 || proof.toString('base64') !== body.data.proofB64) { return fail(401, 'proof_mismatch') }
  const digest = createHash('sha256').update(proof).digest()
  if (!equal(digest, Buffer.from(state.mac, 'base64url'))) { return fail(401, 'proof_mismatch') }
  const hostPublicKey = decodeKey(state.pub)
  if (!hostPublicKey) { return fail(401, 'unknown_challenge') }
  const expiresAt = now + SESSION_TTL_MS
  return json(200, { sessionToken: signSession(env, state.pub, expiresAt), expiresAt, hostFingerprint: deriveRelayHostId(hostPublicKey) })
}

async function mintRelayToken(env: Env, request: Request, raw: unknown, now: number): Promise<Response> {
  const bearer = readBearer(request.headers.get('authorization'))
  const session = bearer ? verifySession(env, bearer, now) : null
  if (!session) { return fail(401, 'invalid_token') }
  const body = RelayTokenBody.safeParse(raw)
  if (!body.success) { return fail(400, 'invalid_request') }
  const hostPublicKey = decodeKey(body.data.hostPublicKeyB64)
  if (!hostPublicKey || body.data.hostPublicKeyB64 !== session.pub || deriveRelayHostId(hostPublicKey) !== body.data.relayHostId) {
    return fail(403, 'host_mismatch')
  }
  const { privateKey } = await signingKey(env)
  const expiresAt = now + RELAY_TOKEN_TTL_MS
  const relayToken = await new SignJWT({ prof: DEFAULT_PROFILE, relayHostId: body.data.relayHostId, purpose: 'host-control' })
    .setProtectedHeader({ alg: 'ES256', kid: KEY_ID })
    .setSubject(`${HOST_PRINCIPAL_PREFIX}${body.data.relayHostId}`)
    .setAudience(env.RELAY_JWT_AUDIENCE)
    .setIssuedAt(Math.floor(now / 1000))
    .setExpirationTime(Math.floor(expiresAt / 1000))
    .setIssuer(env.RELAY_AUTH_ISSUER ?? 'ceruden-relay')
    .sign(privateKey)
  return json(200, { relayToken, expiresAt })
}
