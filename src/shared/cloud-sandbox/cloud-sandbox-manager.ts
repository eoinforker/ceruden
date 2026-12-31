// Clean-room MIT Ceruden Cloud Sandbox lifecycle manager with idle sleep and mobile wake tokens.

import {
  CERUDEN_CLOUD_PROVIDERS,
  DEFAULT_CLOUD_IDLE_MINUTES,
  MAX_CLOUD_IDLE_MINUTES,
  MIN_CLOUD_IDLE_MINUTES,
  encodeCerudenPairingUri,
  getCloudProviderProfile,
  isCerudenCloudProvider,
  sanitizeCloudRegion,
  sanitizeCloudSandboxName,
  validateCloudRepoUrl,
  type CerudenCloudCreateSandboxArgs,
  type CerudenCloudProvider,
  type CerudenCloudSandbox,
  type CerudenCloudSandboxState,
  type CerudenCloudStatus,
  type CerudenCloudWakeTokenIssue
} from './cloud-sandbox-contract'

const DEFAULT_MAX_SANDBOXES = 32
const DEFAULT_PAIRING_TTL_MS = 24 * 60 * 60 * 1000
const DEFAULT_WAKE_TOKEN_TTL_MINUTES = 60 * 24 * 7
const DEFAULT_RELAY_BASE_URL = 'wss://relay.ceruden.local/e2ee'

export type CerudenCloudSandboxManagerOptions = {
  readonly defaultProvider?: CerudenCloudProvider
  readonly maxSandboxes?: number
  readonly relayBaseUrl?: string
  readonly now?: () => number
}

export type CerudenCloudWakeResult =
  | { readonly woke: true; readonly state: 'running' }
  | {
      readonly woke: false
      readonly state: CerudenCloudSandboxState | 'not_found'
      readonly reason: string
    }

type StoredWakeToken = {
  readonly tokenId: string
  readonly sandboxId: string
  readonly digestHex: string
  readonly expiresAt: number
  revoked: boolean
}

type StoredSandbox = { sandbox: CerudenCloudSandbox; wakeTokenIds: Set<string> }

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength)
  globalThis.crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

async function sha256Hex(input: string): Promise<string> {
  const digest = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

function constantTimeEqualHex(left: string, right: string): boolean {
  if (left.length !== right.length) {
    return false
  }
  let diff = 0
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i)
  }
  return diff === 0
}

const clampIdleMinutes = (raw: number | undefined): number =>
  raw === undefined || !Number.isFinite(raw)
    ? DEFAULT_CLOUD_IDLE_MINUTES
    : Math.max(MIN_CLOUD_IDLE_MINUTES, Math.min(MAX_CLOUD_IDLE_MINUTES, Math.floor(raw)))

export class CerudenCloudSandboxManager {
  private readonly defaultProvider: CerudenCloudProvider
  private readonly maxSandboxes: number
  private readonly relayBaseUrl: string
  private readonly now: () => number
  private readonly sandboxes = new Map<string, StoredSandbox>()
  private readonly wakeTokens = new Map<string, StoredWakeToken>()

  constructor(options: CerudenCloudSandboxManagerOptions = {}) {
    this.defaultProvider = options.defaultProvider ?? 'cloudflare'
    this.maxSandboxes = Math.max(1, Math.floor(options.maxSandboxes ?? DEFAULT_MAX_SANDBOXES))
    this.relayBaseUrl = (options.relayBaseUrl ?? DEFAULT_RELAY_BASE_URL).replace(/\/+$/, '')
    this.now = options.now ?? (() => Date.now())
  }

  getStatus(): CerudenCloudStatus {
    this.sweepIdleSandboxes()
    const list = [...this.sandboxes.values()]
      .map((entry) => entry.sandbox)
      .sort((a, b) => b.createdAt - a.createdAt)
    return {
      ready: true,
      defaultProvider: this.defaultProvider,
      supportedProviders: CERUDEN_CLOUD_PROVIDERS,
      activeCount: list.filter((s) => s.state === 'running' || s.state === 'provisioning').length,
      sleepingCount: list.filter((s) => s.state === 'sleeping').length,
      sandboxes: list
    }
  }

  getSandbox(id: string): CerudenCloudSandbox | null {
    this.sweepIdleSandboxes()
    return this.sandboxes.get(id)?.sandbox ?? null
  }

  async createSandbox(args: CerudenCloudCreateSandboxArgs): Promise<CerudenCloudSandbox> {
    this.sweepIdleSandboxes()
    const liveCount = [...this.sandboxes.values()].filter(
      (e) => e.sandbox.state !== 'stopped'
    ).length
    if (liveCount >= this.maxSandboxes) {
      throw new Error(`Sandbox limit reached (${this.maxSandboxes} active sandboxes).`)
    }
    const name = sanitizeCloudSandboxName(args.name)
    const provider: CerudenCloudProvider = args.provider ?? this.defaultProvider
    if (!isCerudenCloudProvider(provider)) {
      throw new Error(
        'Unsupported cloud provider: expected cloudflare, fly, byo-ssh, or tailscale.'
      )
    }
    const profile = getCloudProviderProfile(provider)
    const region = sanitizeCloudRegion(args.region, provider)
    const repoUrl = validateCloudRepoUrl(args.repoUrl)
    const createdAt = this.now()
    const id = `csb_${randomHex(8)}`
    const e2eePubKey = `ceruden_pk_${randomHex(16)}`
    const keyFingerprint = (await sha256Hex(e2eePubKey)).slice(0, 32)
    const wakeOnMobile = args.wakeOnMobile ?? true
    const initialWake = await this.mintWakeTokenRecord(
      id,
      DEFAULT_WAKE_TOKEN_TTL_MINUTES,
      createdAt
    )
    const pairingUri = encodeCerudenPairingUri({
      v: 1,
      kind: 'ceruden-cloud-sandbox',
      sandboxId: id,
      provider,
      region,
      e2eePubKey,
      relayUrl: `${this.relayBaseUrl}/${provider}/${id}`,
      wakeTokenId: initialWake.tokenId,
      expiresAt: createdAt + DEFAULT_PAIRING_TTL_MS
    })
    const sandbox: CerudenCloudSandbox = {
      id,
      name,
      provider,
      region,
      state: 'running',
      repoUrl,
      pairingUri,
      keyFingerprint,
      sleepPolicy: {
        idleMinutes: clampIdleMinutes(args.idleMinutes),
        wakeOnMobile,
        preserveWorkspaceDisk: profile.supportsIdleSleep
      },
      wakeTokenId: wakeOnMobile ? initialWake.tokenId : null,
      createdAt,
      lastActiveAt: createdAt,
      stoppedAt: null
    }
    const wakeTokenIds = new Set<string>()
    if (wakeOnMobile) {
      wakeTokenIds.add(initialWake.tokenId)
    } else {
      this.wakeTokens.delete(initialWake.tokenId)
    }
    this.sandboxes.set(id, { sandbox, wakeTokenIds })
    return sandbox
  }

  stopSandbox(id: string): { stopped: boolean } {
    if (typeof id !== 'string' || id.trim().length === 0) {
      throw new TypeError('Sandbox id must be a non-empty string.')
    }
    const entry = this.sandboxes.get(id.trim())
    if (!entry || entry.sandbox.state === 'stopped') {
      return { stopped: false }
    }
    for (const tokenId of entry.wakeTokenIds) {
      const token = this.wakeTokens.get(tokenId)
      if (token) {
        token.revoked = true
      }
    }
    entry.sandbox = { ...entry.sandbox, state: 'stopped', wakeTokenId: null, stoppedAt: this.now() }
    return { stopped: true }
  }

  touchActivity(id: string): boolean {
    const entry = this.sandboxes.get(id)
    if (!entry || entry.sandbox.state === 'stopped' || entry.sandbox.state === 'error') {
      return false
    }
    entry.sandbox = { ...entry.sandbox, state: 'running', lastActiveAt: this.now() }
    return true
  }

  sweepIdleSandboxes(atMs: number = this.now()): string[] {
    const transitioned: string[] = []
    for (const entry of this.sandboxes.values()) {
      const { sandbox } = entry
      if (
        sandbox.state !== 'running' ||
        !getCloudProviderProfile(sandbox.provider).supportsIdleSleep
      ) {
        continue
      }
      if (atMs - sandbox.lastActiveAt >= sandbox.sleepPolicy.idleMinutes * 60_000) {
        entry.sandbox = { ...sandbox, state: 'sleeping' }
        transitioned.push(sandbox.id)
      }
    }
    return transitioned
  }

  async issueMobileWakeToken(
    sandboxId: string,
    ttlMinutes: number = DEFAULT_WAKE_TOKEN_TTL_MINUTES
  ): Promise<CerudenCloudWakeTokenIssue> {
    const entry = this.sandboxes.get(sandboxId)
    if (!entry || entry.sandbox.state === 'stopped') {
      throw new Error(`Sandbox "${sandboxId}" is not available for mobile wake.`)
    }
    if (!entry.sandbox.sleepPolicy.wakeOnMobile) {
      throw new Error(`Sandbox "${sandboxId}" has mobile wake disabled.`)
    }
    const issued = await this.mintWakeTokenRecord(sandboxId, ttlMinutes, this.now())
    entry.wakeTokenIds.add(issued.tokenId)
    entry.sandbox = { ...entry.sandbox, wakeTokenId: issued.tokenId }
    return issued
  }

  async wakeWithMobileToken(sandboxId: string, wakeToken: string): Promise<CerudenCloudWakeResult> {
    this.sweepIdleSandboxes()
    const entry = this.sandboxes.get(sandboxId)
    if (!entry) {
      return { woke: false, state: 'not_found', reason: 'Sandbox not found.' }
    }
    if (entry.sandbox.state === 'stopped') {
      return { woke: false, state: 'stopped', reason: 'Stopped sandboxes cannot be woken.' }
    }
    if (!entry.sandbox.sleepPolicy.wakeOnMobile) {
      return { woke: false, state: entry.sandbox.state, reason: 'Mobile wake is disabled.' }
    }
    const nowMs = this.now()
    const candidateHex = await sha256Hex(wakeToken)
    const matched = [...entry.wakeTokenIds].some((tokenId) => {
      const rec = this.wakeTokens.get(tokenId)
      return Boolean(
        rec &&
        !rec.revoked &&
        rec.expiresAt > nowMs &&
        constantTimeEqualHex(rec.digestHex, candidateHex)
      )
    })
    if (!matched) {
      return {
        woke: false,
        state: entry.sandbox.state,
        reason: 'Invalid, revoked, or expired mobile wake token.'
      }
    }
    entry.sandbox = { ...entry.sandbox, state: 'running', lastActiveAt: nowMs }
    return { woke: true, state: 'running' }
  }

  dispose(): void {
    for (const id of Array.from(this.sandboxes.keys())) {
      this.stopSandbox(id)
    }
    this.wakeTokens.clear()
  }

  private async mintWakeTokenRecord(
    sandboxId: string,
    ttlMinutes: number,
    issuedAt: number
  ): Promise<CerudenCloudWakeTokenIssue> {
    const safeTtl = Number.isFinite(ttlMinutes) && ttlMinutes > 0 ? ttlMinutes : 60
    const tokenId = `cwt_${randomHex(6)}`
    const wakeToken = `ceruden_wake_${randomHex(24)}`
    const digestHex = await sha256Hex(wakeToken)
    const expiresAt = issuedAt + Math.floor(safeTtl * 60_000)
    this.wakeTokens.set(tokenId, { tokenId, sandboxId, digestHex, expiresAt, revoked: false })
    return { tokenId, sandboxId, wakeToken, expiresAt }
  }
}

export function createCerudenCloudSandboxManager(
  options?: CerudenCloudSandboxManagerOptions
): CerudenCloudSandboxManager {
  return new CerudenCloudSandboxManager(options)
}
