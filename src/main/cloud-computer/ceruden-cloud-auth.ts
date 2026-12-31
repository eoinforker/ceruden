import { randomBytes } from 'node:crypto'
import type { CerudenCloudAuthDeepLink } from '../../shared/cloud-computer/ceruden-cloud-auth-link'
import {
  CerudenCloudApiClient,
  formatCerudenCloudCredential,
  resolveCerudenCloudBaseUrl,
  type CerudenCloudFetch
} from './ceruden-cloud-api-client'
import { readCloudComputerPreferences, writeCloudComputerPreferences } from './cloud-computer-files'
import { saveProviderKey } from './provider-key-store'

/** Long enough to pay in the browser on the way. */
const STATE_TTL_MS = 60 * 60_000
const MAX_PENDING_STATES = 16

type PendingSignIn = {
  baseUrl: string
  expiresAt: number
}

const pendingSignIns = new Map<string, PendingSignIn>()
const authListeners = new Set<() => void>()

export function onCerudenCloudAuthChanged(listener: () => void): () => void {
  authListeners.add(listener)
  return () => {
    authListeners.delete(listener)
  }
}

export function notifyCerudenCloudAuthChanged(): void {
  for (const listener of authListeners) {
    listener()
  }
}

function pruneExpiredStates(now: number): void {
  for (const [state, entry] of pendingSignIns) {
    if (entry.expiresAt <= now) {
      pendingSignIns.delete(state)
    }
  }
  while (pendingSignIns.size > MAX_PENDING_STATES) {
    const oldest = pendingSignIns.keys().next().value
    if (!oldest) {
      break
    }
    pendingSignIns.delete(oldest)
  }
}

/**
 * Generates a one-time CSRF state nonce and returns the browser sign-in URL
 * for 1-click GitHub sign-in to Ceruden Cloud.
 */
export function startCerudenCloudSignIn(options: { baseUrl?: string; now?: number } = {}): {
  signInUrl: string
  state: string
} {
  const now = options.now ?? Date.now()
  pruneExpiredStates(now)
  const baseUrl = resolveCerudenCloudBaseUrl(options.baseUrl)
  const state = randomBytes(18).toString('base64url')
  pendingSignIns.set(state, { baseUrl, expiresAt: now + STATE_TTL_MS })
  const url = new URL(`${baseUrl}/auth/github`)
  url.searchParams.set('state', state)
  return { signInUrl: url.toString(), state }
}

/** Validates and consumes a pending state nonce; returns its baseUrl or null when invalid/expired. */
export function consumeCerudenCloudSignInState(state: string, now = Date.now()): string | null {
  pruneExpiredStates(now)
  const entry = pendingSignIns.get(state)
  if (!entry) {
    return null
  }
  pendingSignIns.delete(state)
  if (entry.expiresAt <= now) {
    return null
  }
  return entry.baseUrl
}

/**
 * Completes a `ceruden://cloud/auth?t=<token>&s=<state>` deep-link callback:
 * verifies CSRF state, checks `/v1/me`, seals the session token in the OS keyring,
 * switches active provider to `ceruden-cloud`, and notifies open Settings views.
 */
export async function completeCerudenCloudAuthDeepLink(
  link: CerudenCloudAuthDeepLink,
  options: {
    userDataDir: string
    fetch?: CerudenCloudFetch
    saveKey?: (credential: string) => Promise<void>
    now?: number
  }
): Promise<{ ok: true; handle: string } | { ok: false; error: string }> {
  const expectedBaseUrl = consumeCerudenCloudSignInState(link.state, options.now)
  if (!expectedBaseUrl) {
    return { ok: false, error: 'Sign-in link expired or did not match an active sign-in request.' }
  }
  const baseUrl = link.baseUrl ?? expectedBaseUrl
  const credential = formatCerudenCloudCredential({ baseUrl, token: link.token })
  try {
    const client = new CerudenCloudApiClient(
      { baseUrl, token: link.token },
      options.fetch ? { fetch: options.fetch } : {}
    )
    const account = await client.me()
    await (options.saveKey
      ? options.saveKey(credential)
      : saveProviderKey('ceruden-cloud', credential))
    const prefs = await readCloudComputerPreferences(options.userDataDir)
    await writeCloudComputerPreferences(options.userDataDir, {
      ...prefs,
      provider: 'ceruden-cloud'
    })
    notifyCerudenCloudAuthChanged()
    return { ok: true, handle: account.handle }
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Could not verify Ceruden Cloud session.'
    }
  }
}

export function resetPendingCerudenCloudSignInsForTest(): void {
  pendingSignIns.clear()
}
