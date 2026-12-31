// Clean-room MIT contract for Ceruden Cloud Sandboxes and E2EE mobile pairing descriptors.

export type CerudenCloudProvider = 'cloudflare' | 'fly' | 'byo-ssh' | 'tailscale'
export type CerudenCloudSandboxState = 'provisioning' | 'running' | 'sleeping' | 'stopped' | 'error'

export type CerudenCloudSleepPolicy = {
  readonly idleMinutes: number
  readonly wakeOnMobile: boolean
  readonly preserveWorkspaceDisk: boolean
}

export type CerudenCloudProviderProfile = {
  readonly provider: CerudenCloudProvider
  readonly label: string
  readonly defaultRegion: string
  readonly supportsLaptopClosed: boolean
  readonly supportsIdleSleep: boolean
  readonly transport: 'e2ee-relay' | 'tailscale-serve' | 'ssh-tunnel'
  readonly description: string
}

export type CerudenCloudCreateSandboxArgs = {
  readonly name: string
  readonly repoUrl?: string
  readonly region?: string
  readonly provider?: CerudenCloudProvider
  readonly idleMinutes?: number
  readonly wakeOnMobile?: boolean
}

export type CerudenCloudSandbox = {
  readonly id: string
  readonly name: string
  readonly provider: CerudenCloudProvider
  readonly region: string
  readonly state: CerudenCloudSandboxState
  readonly repoUrl: string | null
  readonly pairingUri: string
  readonly keyFingerprint: string
  readonly sleepPolicy: CerudenCloudSleepPolicy
  readonly wakeTokenId: string | null
  readonly createdAt: number
  readonly lastActiveAt: number
  readonly stoppedAt: number | null
}

export type CerudenCloudStatus = {
  readonly ready: boolean
  readonly defaultProvider: CerudenCloudProvider
  readonly supportedProviders: readonly CerudenCloudProviderProfile[]
  readonly activeCount: number
  readonly sleepingCount: number
  readonly sandboxes: readonly CerudenCloudSandbox[]
}

export type CerudenCloudPairingPayload = {
  readonly v: 1
  readonly kind: 'ceruden-cloud-sandbox'
  readonly sandboxId: string
  readonly provider: CerudenCloudProvider
  readonly region: string
  readonly e2eePubKey: string
  readonly relayUrl: string
  readonly wakeTokenId: string
  readonly expiresAt: number
}

export type CerudenCloudWakeTokenIssue = {
  readonly tokenId: string
  readonly sandboxId: string
  readonly wakeToken: string
  readonly expiresAt: number
}

export const CERUDEN_CLOUD_PAIRING_SCHEME = 'ceruden://pair'
export const DEFAULT_CLOUD_IDLE_MINUTES = 15
export const MIN_CLOUD_IDLE_MINUTES = 1
export const MAX_CLOUD_IDLE_MINUTES = 240
export const MAX_PAIRING_URI_CHARS = 4096

const SANDBOX_NAME_RE = /^[a-zA-Z0-9][a-zA-Z0-9 ._-]{0,63}$/
const REGION_RE = /^[a-z0-9][a-z0-9-]{0,31}$/i
const GIT_SCP_REPO_RE = /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+:[a-zA-Z0-9._/-]+$/

export const CERUDEN_CLOUD_PROVIDERS: readonly CerudenCloudProviderProfile[] = [
  {
    provider: 'cloudflare',
    label: 'Cloudflare Containers',
    defaultRegion: 'wnam',
    supportsLaptopClosed: true,
    supportsIdleSleep: true,
    transport: 'e2ee-relay',
    description: 'Edge-scheduled container sandbox with automatic idle sleep and mobile wake.'
  },
  {
    provider: 'fly',
    label: 'Fly Machines',
    defaultRegion: 'lhr',
    supportsLaptopClosed: true,
    supportsIdleSleep: true,
    transport: 'e2ee-relay',
    description: 'Persistent-volume Fly Machine that suspends when idle and resumes on demand.'
  },
  {
    provider: 'byo-ssh',
    label: 'BYO SSH Host',
    defaultRegion: 'self-hosted',
    supportsLaptopClosed: true,
    supportsIdleSleep: false,
    transport: 'ssh-tunnel',
    description: 'Bring-your-own Linux/macOS host bridged over an authenticated SSH tunnel.'
  },
  {
    provider: 'tailscale',
    label: 'Tailscale Private Node',
    defaultRegion: 'tailnet',
    supportsLaptopClosed: true,
    supportsIdleSleep: false,
    transport: 'tailscale-serve',
    description: 'Always-on node on your private tailnet using Ceruden E2EE pairing.'
  }
] as const

const PROVIDER_MAP = new Map<CerudenCloudProvider, CerudenCloudProviderProfile>(
  CERUDEN_CLOUD_PROVIDERS.map((entry) => [entry.provider, entry])
)

export function isCerudenCloudProvider(value: unknown): value is CerudenCloudProvider {
  return typeof value === 'string' && PROVIDER_MAP.has(value as CerudenCloudProvider)
}

export const getCloudProviderProfile = (
  provider: CerudenCloudProvider
): CerudenCloudProviderProfile => PROVIDER_MAP.get(provider)!

export function sanitizeCloudSandboxName(raw: string): string {
  if (typeof raw !== 'string') {
    throw new TypeError('Sandbox name must be a string.')
  }
  const trimmed = raw.trim()
  if (!SANDBOX_NAME_RE.test(trimmed)) {
    throw new Error('Sandbox name must be 1-64 characters using letters, numbers, spaces, . _ -.')
  }
  return trimmed
}

export function sanitizeCloudRegion(
  raw: string | undefined,
  provider: CerudenCloudProvider
): string {
  if (raw === undefined || raw.trim().length === 0) {
    return getCloudProviderProfile(provider).defaultRegion
  }
  const trimmed = raw.trim().toLowerCase()
  if (!REGION_RE.test(trimmed)) {
    throw new Error('Cloud sandbox region must be alphanumeric with optional hyphens.')
  }
  return trimmed
}

export function validateCloudRepoUrl(raw: string | undefined): string | null {
  if (raw === undefined) {
    return null
  }
  if (typeof raw !== 'string') {
    throw new TypeError('Repository URL must be a string.')
  }
  const trimmed = raw.trim()
  if (trimmed.length === 0) {
    return null
  }
  if (trimmed.length > 512 || /[\s\0\r\n]/.test(trimmed)) {
    throw new Error('Repository URL must not contain whitespace or control characters.')
  }
  if (GIT_SCP_REPO_RE.test(trimmed)) {
    return trimmed
  }
  let parsed: URL
  try {
    parsed = new URL(trimmed)
  } catch {
    throw new Error('Repository URL must be a valid https:// or ssh:// git URL.')
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'ssh:') {
    throw new Error('Repository URL must use https:// or ssh://.')
  }
  if (parsed.protocol === 'https:' && (parsed.username !== '' || parsed.password !== '')) {
    throw new Error('Repository URL must not embed credentials.')
  }
  return trimmed
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToBytes(input: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) {
    throw new Error('Invalid base64url payload in Ceruden pairing URI.')
  }
  const padded =
    input.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (input.length % 4)) % 4)
  const binary = atob(padded)
  return Uint8Array.from(binary, (ch) => ch.charCodeAt(0))
}

export function encodeCerudenPairingUri(payload: CerudenCloudPairingPayload): string {
  const encoded = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)))
  const uri = `${CERUDEN_CLOUD_PAIRING_SCHEME}?code=${encoded}`
  if (uri.length > MAX_PAIRING_URI_CHARS) {
    throw new Error('Ceruden pairing URI exceeds maximum allowed length.')
  }
  return uri
}

export function decodeCerudenPairingUri(uri: string): CerudenCloudPairingPayload {
  if (typeof uri !== 'string' || uri.length === 0 || uri.length > MAX_PAIRING_URI_CHARS) {
    throw new Error('Invalid Ceruden pairing URI length.')
  }
  let parsed: URL
  try {
    parsed = new URL(uri)
  } catch {
    throw new Error('Malformed Ceruden pairing URI.')
  }
  if (
    parsed.protocol !== 'ceruden:' ||
    parsed.hostname !== 'pair' ||
    (parsed.pathname !== '' && parsed.pathname !== '/')
  ) {
    throw new Error('Ceruden pairing URI must use the exact ceruden://pair authority.')
  }
  const code = parsed.searchParams.get('code')
  if (!code) {
    throw new Error('Ceruden pairing URI is missing the code parameter.')
  }
  const raw = JSON.parse(new TextDecoder().decode(base64UrlToBytes(code))) as Record<
    string,
    unknown
  >
  if (
    !raw ||
    typeof raw !== 'object' ||
    raw.v !== 1 ||
    raw.kind !== 'ceruden-cloud-sandbox' ||
    typeof raw.sandboxId !== 'string' ||
    !isCerudenCloudProvider(raw.provider) ||
    typeof raw.region !== 'string' ||
    typeof raw.e2eePubKey !== 'string' ||
    typeof raw.relayUrl !== 'string' ||
    typeof raw.wakeTokenId !== 'string' ||
    typeof raw.expiresAt !== 'number'
  ) {
    throw new Error('Invalid Ceruden cloud sandbox pairing payload.')
  }
  return {
    v: 1,
    kind: 'ceruden-cloud-sandbox',
    sandboxId: raw.sandboxId,
    provider: raw.provider,
    region: raw.region,
    e2eePubKey: raw.e2eePubKey,
    relayUrl: raw.relayUrl,
    wakeTokenId: raw.wakeTokenId,
    expiresAt: raw.expiresAt
  }
}
