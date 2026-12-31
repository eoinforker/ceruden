import type { HostAccountSignInPhase } from './agent-accounts/host-account-sign-in-types'
import type { CerudenCloudOrgSummary } from './ceruden-profiles/ceruden-profiles'

/** Where the host saves its sign-in; sign-in is refused unless it is sealed. */
export type CerudenAccountStorage =
  | { kind: 'os-keychain' }
  /** Sealed with a key kept on the host; `warning` is shown at sign-in and in status. */
  | { kind: 'host-key'; warning: string }
  | { kind: 'refused'; reason: string }

/** The host's one Ceruden account as it reports it to a client. */
export type CerudenAccountServerStatus = {
  state: 'signed-in' | 'signed-out' | 'reconnect-required' | 'unconfigured'
  userId?: string
  email?: string
  displayName?: string
  orgId?: string
  orgName?: string
  organizations?: CerudenCloudOrgSummary[]
  /** When Ceruden Cloud last confirmed the session (capability refresh), epoch ms. */
  lastConfirmedAt?: number
  /** Why the host signed out on its own, when it knows. */
  reason?: string
  storage: CerudenAccountStorage
}

/** `switch-account` replaces a signed-in account; `sign-in` is refused while one is signed in. */
export type CerudenAccountSignInIntent = 'sign-in' | 'switch-account'

export type CerudenAccountMachinePlatform = 'macos' | 'linux' | 'windows'

/** Everything the client needs to build the authorize link; the verifier stays on the host. */
export type CerudenAccountAuthorizeRequest = {
  authorizeEndpoint: string
  /** The client refuses when this is not its own Ceruden Cloud, before spending the single-use code. */
  authorizeOrigin: string
  clientId: string
  scope: string
  codeChallenge: string
  codeChallengeMethod: 'S256'
  state: string
  nonce: string
  localProfileId: string
  machineLabel: string
  machinePlatform: CerudenAccountMachinePlatform
  /** The page that shows a code to paste, for terminal and phone sign-ins. */
  hostedCodePageUrl: string
}

/** Approve in any browser: the person opens the link, checks the code matches, and approves;
 * the host learns of it from Ceruden Cloud, so nothing is copied back. */
export type CerudenAccountApprovalPrompt = {
  kind: 'approve-in-browser'
  verificationUrl: string
  /** Shown in the terminal and on the approval page, so the person can tell the two belong together. */
  userCode: string
  machineLabel: string
  expiresAt: number
}

// Why fail-closed: a paired computer sends this link and the phone/desktop opens it, so clients
// must never trust an unconfigured host or fall back to an upstream sign-in origin.
function configuredDefaultSignInOrigin(): string | null {
  if (typeof process === 'undefined' || !process.env) {
    return null
  }
  const raw =
    process.env.EXPO_PUBLIC_CERUDEN_CLOUD_LOGIN_URL?.trim() ||
    process.env.EXPO_PUBLIC_PERIENT_CLOUD_LOGIN_URL?.trim() ||
    process.env.CERUDEN_CLOUD_LOGIN_URL?.trim() ||
    process.env.PERIENT_CLOUD_LOGIN_URL?.trim() ||
    process.env.CERUDEN_CLOUD_API_URL?.trim()
  if (!raw) {
    return null
  }
  try {
    const parsed = new URL(raw)
    const loopback =
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '[::1]'
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback)) {
      return null
    }
    if (parsed.username || parsed.password) {
      return null
    }
    return parsed.origin
  } catch {
    return null
  }
}

/** Whether `url` has the same http(s) origin as `expectedUrl` (an origin or endpoint URL) with no userinfo. */
export function isOnCerudenCloudOrigin(url: string, expectedUrl: string): boolean {
  try {
    const actual = new URL(url)
    const expected = new URL(expectedUrl)
    return (
      (actual.protocol === 'https:' || actual.protocol === 'http:') &&
      actual.origin === expected.origin &&
      !actual.username &&
      !actual.password
    )
  } catch {
    return false
  }
}

/** Whether `url` is a page of the configured cloud sign-in site; fails closed when unconfigured. */
export function isCerudenCloudSignInPage(url: string, configuredOrigin?: string | null): boolean {
  const origin = configuredOrigin?.trim() || configuredDefaultSignInOrigin()
  if (!origin) {
    return false
  }
  return isOnCerudenCloudOrigin(url, origin)
}

export type CerudenAccountSignInPrompt =
  | CerudenAccountAuthorizeRequest
  | CerudenAccountApprovalPrompt

export function isCerudenAccountApprovalPrompt(
  prompt: CerudenAccountSignInPrompt | undefined
): prompt is CerudenAccountApprovalPrompt {
  return prompt !== undefined && 'kind' in prompt && prompt.kind === 'approve-in-browser'
}

export type CerudenAccountSignInStatus = {
  flowId: string
  provider: CerudenAccountSignInIntent
  revision: number
  phase: HostAccountSignInPhase
  prompt?: CerudenAccountSignInPrompt
  error?: string
  /** A HOST_COPY code for `error`; a client that knows it shows its own words, else `error`. */
  errorCode?: string
  errorParams?: Record<string, string>
  account?: CerudenAccountServerStatus
}
