/**
 * Parses and formats `ceruden://cloud/auth?t=<sessionToken>&s=<nonce>[&u=<controlPlaneUrl>]`
 * deep links returned after 1-click browser sign-in to Ceruden Cloud.
 */

export type CerudenCloudAuthDeepLink = {
  token: string
  state: string
  baseUrl?: string
}

const TOKEN_PATTERN = /^[A-Za-z0-9._-]{16,512}$/
const STATE_PATTERN = /^[A-Za-z0-9_-]{12,128}$/

function isAllowedControlPlaneUrl(raw: string): boolean {
  let parsed: URL
  try {
    parsed = new URL(raw)
  } catch {
    return false
  }
  if (parsed.protocol === 'https:') {
    return Boolean(parsed.hostname)
  }
  if (parsed.protocol === 'http:') {
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost'
  }
  return false
}

export function parseCerudenCloudAuthDeepLink(value: string): CerudenCloudAuthDeepLink | null {
  if (!value.startsWith('ceruden://cloud/auth')) {
    return null
  }
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    return null
  }
  if (
    parsed.protocol !== 'ceruden:' ||
    parsed.hostname !== 'cloud' ||
    parsed.pathname !== '/auth'
  ) {
    return null
  }
  const token = parsed.searchParams.get('t')?.trim() ?? ''
  const state = parsed.searchParams.get('s')?.trim() ?? ''
  const rawBaseUrl = parsed.searchParams.get('u')?.trim() ?? ''
  if (!TOKEN_PATTERN.test(token) || !STATE_PATTERN.test(state)) {
    return null
  }
  if (rawBaseUrl && !isAllowedControlPlaneUrl(rawBaseUrl)) {
    return null
  }
  return {
    token,
    state,
    ...(rawBaseUrl ? { baseUrl: rawBaseUrl.replace(/\/+$/, '') } : {})
  }
}

export function formatCerudenCloudAuthDeepLink(link: CerudenCloudAuthDeepLink): string {
  const url = new URL('ceruden://cloud/auth')
  url.searchParams.set('t', link.token)
  url.searchParams.set('s', link.state)
  if (link.baseUrl) {
    url.searchParams.set('u', link.baseUrl)
  }
  return url.toString()
}
