const SHARE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/

function addShareHostCandidate(hosts: Set<string>, raw: string | undefined): void {
  const trimmed = raw?.trim()
  if (!trimmed) {
    return
  }
  try {
    const parsed = trimmed.includes('://') ? new URL(trimmed) : new URL(`https://${trimmed}`)
    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      !parsed.username &&
      !parsed.password &&
      parsed.hostname
    ) {
      hosts.add(parsed.hostname.toLowerCase())
    }
  } catch {
    // Ignore malformed host configuration entries.
  }
}

export function resolveConfiguredShareHosts(
  env?: Record<string, string | undefined>
): ReadonlySet<string> {
  const hosts = new Set<string>()
  const source = env ?? (typeof process !== 'undefined' ? process.env : undefined)
  if (!source) {
    return hosts
  }
  const list = source.CERUDEN_SHARE_HOSTS || source.PERIENT_SHARE_HOSTS || ''
  for (const entry of list.split(',')) {
    addShareHostCandidate(hosts, entry)
  }
  // Keep static dot-notation access when reading default process.env so Expo/Metro can inline it.
  const expoShareUrl =
    env !== undefined
      ? env.EXPO_PUBLIC_CERUDEN_SHARE_URL || env.EXPO_PUBLIC_PERIENT_SHARE_URL
      : typeof process !== 'undefined'
        ? process.env.EXPO_PUBLIC_CERUDEN_SHARE_URL || process.env.EXPO_PUBLIC_PERIENT_SHARE_URL
        : undefined
  addShareHostCandidate(hosts, expoShareUrl)
  addShareHostCandidate(hosts, source.PERIENT_ARTIFACTS_API_URL)
  addShareHostCandidate(hosts, source.CERUDEN_ARTIFACTS_API_URL)
  return hosts
}

/** A link's share id: a bare id, `perient://`/`ceruden://<kind>/share/<id>`, or a configured share page's https URL. */
function parseShareId(
  value: string,
  kind: 'skills' | 'bots',
  allowedHosts: ReadonlySet<string> = resolveConfiguredShareHosts()
): string | null {
  const trimmed = value.trim()
  if (SHARE_ID_PATTERN.test(trimmed)) {
    return trimmed
  }
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    return null
  }
  const path = new RegExp(`^/?${kind}/share/([A-Za-z0-9_-]{1,128})/?$`)
  if (url.protocol === 'ceruden:' || url.protocol === 'perient:') {
    return `${url.host}${url.pathname}`.match(path)?.[1] ?? null
  }
  const developmentHost = url.hostname === 'localhost' || url.hostname === '127.0.0.1'
  if (url.protocol !== 'https:' && !(developmentHost && url.protocol === 'http:')) {
    return null
  }
  if (!allowedHosts.has(url.hostname.toLowerCase()) && !developmentHost) {
    return null
  }
  return url.pathname.match(path)?.[1] ?? null
}

export const parseSkillShareId = (
  value: string,
  allowedHosts?: ReadonlySet<string>
): string | null => parseShareId(value, 'skills', allowedHosts)

export const parseBotShareId = (value: string, allowedHosts?: ReadonlySet<string>): string | null =>
  parseShareId(value, 'bots', allowedHosts)

/** The share id of a launch argument that is a link, never a bare id. */
function shareIdFromArguments(
  argv: readonly string[],
  kind: 'skills' | 'bots',
  allowedHosts?: ReadonlySet<string>
): string | null {
  for (const value of argv) {
    const id = parseShareId(value, kind, allowedHosts)
    if (
      id &&
      (value.includes(`/${kind}/share/`) ||
        value.startsWith('ceruden:') ||
        value.startsWith('perient:'))
    ) {
      return id
    }
  }
  return null
}

export const skillShareIdFromArguments = (
  argv: readonly string[],
  allowedHosts?: ReadonlySet<string>
): string | null => shareIdFromArguments(argv, 'skills', allowedHosts)

export const botShareIdFromArguments = (
  argv: readonly string[],
  allowedHosts?: ReadonlySet<string>
): string | null => shareIdFromArguments(argv, 'bots', allowedHosts)
