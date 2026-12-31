// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import { joinPrefix } from '../security-hygiene/token-prefix'

const SECRET_PATTERNS = [
  'bearer ',
  joinPrefix('sk_', 'live_'),
  joinPrefix('sk_', 'test_'),
  'fal_key',
  joinPrefix('gh', 'p_'),
  joinPrefix('gh', 'o_'),
  joinPrefix('github_', 'pat_'),
  joinPrefix('xox', 'b-'),
  joinPrefix('xox', 'p-'),
  '-----begin ',
  'api_key',
  'apikey',
  'access_token',
  'refresh_token',
  'authorization',
  'password',
  'secret=',
  'cookie'
] as const

const AWS_PREFIXES = [
  joinPrefix('AK', 'IA'),
  joinPrefix('AS', 'IA'),
  joinPrefix('AI', 'DA'),
  joinPrefix('AR', 'OA'),
  joinPrefix('AI', 'PA'),
  joinPrefix('AN', 'PA'),
  joinPrefix('AN', 'VA')
].join('|')

const GH_PREFIXES = [joinPrefix('gh', 's'), joinPrefix('gh', 'r'), joinPrefix('gh', 'u')].join('|')

const SECRET_REGEXES = [
  new RegExp(
    String.raw`(?<![A-Za-z0-9])${joinPrefix('s', 'k-')}(?:proj-|live-|test-)?[A-Za-z0-9_-]{12,}(?![A-Za-z0-9_-])`
  ),
  new RegExp(
    String.raw`(?<![A-Za-z0-9])${joinPrefix('ey', 'J')}[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*)?`
  ),
  new RegExp(
    String.raw`(?<![A-Za-z0-9])${joinPrefix('xa', 'i-')}[A-Za-z0-9_-]{6,}(?![A-Za-z0-9_-])`,
    'i'
  ),
  new RegExp(
    String.raw`(?<![A-Za-z0-9])${joinPrefix('AI', 'za')}[0-9A-Za-z_-]{10,}(?![A-Za-z0-9_-])`
  ),
  new RegExp(String.raw`(?<![A-Za-z0-9])(?:${AWS_PREFIXES})[0-9A-Z]{16}(?![0-9A-Z])`),
  new RegExp(
    String.raw`(?<![A-Za-z0-9])${joinPrefix('xo', 'x')}[baprs]-[A-Za-z0-9-]{8,}(?![A-Za-z0-9-])`,
    'i'
  ),
  new RegExp(String.raw`(?<![A-Za-z0-9])(?:${GH_PREFIXES})_[A-Za-z0-9_]{12,}(?![A-Za-z0-9_])`),
  new RegExp(
    String.raw`(?<![A-Za-z0-9])${joinPrefix('gl', 'pat-')}[A-Za-z0-9_-]{12,}(?![A-Za-z0-9_-])`
  ),
  new RegExp(
    String.raw`(?<![A-Za-z0-9])(?:${joinPrefix('rk_', 'live_')}|${joinPrefix('wh', 'sec_')})[A-Za-z0-9]{12,}(?![A-Za-z0-9])`
  ),
  new RegExp(String.raw`(?<![A-Za-z0-9])${joinPrefix('np', 'm_')}[A-Za-z0-9]{20,}(?![A-Za-z0-9])`),
  new RegExp(
    String.raw`(?<![A-Za-z0-9])${joinPrefix('py', 'pi-')}[A-Za-z0-9_-]{20,}(?![A-Za-z0-9_-])`
  ),
  new RegExp(
    String.raw`(?<![A-Za-z0-9])SG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}(?![A-Za-z0-9_-])`
  ),
  new RegExp(String.raw`(?<![A-Za-z0-9])${joinPrefix('h', 'f_')}[A-Za-z0-9]{12,}(?![A-Za-z0-9])`),
  new RegExp(String.raw`(?<![A-Za-z0-9])${joinPrefix('ya', '29\\.')}[A-Za-z0-9._-]{12,}`),
  /(?<![A-Za-z0-9])aws[-_]?secret[-_]?access[-_]?key(?![A-Za-z0-9])/i,
  /(?<![A-Za-z0-9])(?:x[-_])?api[-_]?key(?![A-Za-z0-9])/i,
  /(?<![A-Za-z0-9])client[-_]?secret(?![A-Za-z0-9])/i,
  /(?<![A-Za-z0-9])Basic\s+(?=[A-Za-z0-9+/=]*(?:[0-9+/=]|[A-Z].*[a-z]|[a-z].*[A-Z]))[A-Za-z0-9+/]{8,}={0,2}(?![A-Za-z0-9+/=])/,
  /(?:^|[^a-z0-9+.-])[a-z][a-z0-9+.-]{1,15}:\/\/[^/\s:@]*:[^/\s@]+@/i
] as const

const SAFE_ATTRS = new Set([
  'role',
  'id',
  'name',
  'type',
  'placeholder',
  'href',
  'alt',
  'title',
  'data-testid',
  'data-slot',
  'data-state'
])

function stripLoneSurrogates(value: string): string {
  let result = ''
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = i + 1 < value.length ? value.charCodeAt(i + 1) : 0
      if (next >= 0xdc00 && next <= 0xdfff) {
        result += value[i]! + value[i + 1]!
        i += 1
      }
      continue
    }
    if (code >= 0xdc00 && code <= 0xdfff) {
      continue
    }
    result += value[i]!
  }
  return result
}

export function normalizeSecretScrubInput(value: string): string {
  return stripLoneSurrogates(value.replace(/\0/g, ''))
}

export function sliceSurrogateSafe(value: string, maxUnits: number): string {
  if (maxUnits <= 0) {
    return ''
  }
  if (value.length <= maxUnits) {
    return value
  }
  let end = maxUnits
  const code = value.charCodeAt(end - 1)
  if (code >= 0xd800 && code <= 0xdbff) {
    end -= 1
  }
  return value.slice(0, end)
}

export function sanitizeDesignUrl(rawUrl: unknown): string {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return ''
  }
  try {
    const parsed = new URL(rawUrl)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return ''
    }
    parsed.username = ''
    parsed.password = ''
    parsed.search = ''
    parsed.hash = ''
    return parsed.toString()
  } catch {
    return ''
  }
}

export function scrubDesignText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') {
    return ''
  }
  const clean = normalizeSecretScrubInput(raw).trim()
  if (!clean) {
    return ''
  }
  const lower = clean.toLowerCase()
  if (
    SECRET_PATTERNS.some((pattern) => lower.includes(pattern)) ||
    SECRET_REGEXES.some((re) => re.test(clean))
  ) {
    return '[redacted]'
  }
  return clean.length <= maxLen ? clean : `${sliceSurrogateSafe(clean, maxLen)} (truncated)`
}

export type ClampedElement = {
  readonly pageUrl: string
  readonly tag: string
  readonly selector: string
  readonly text: string
  readonly source?: { readonly file: string; readonly line: number }
  readonly attributes: Record<string, string>
  readonly styles: Record<string, string>
}

export function clampElementPayload(raw: unknown): ClampedElement | null {
  if (!raw || typeof raw !== 'object') {
    return null
  }
  const obj = raw as Record<string, unknown>
  const rawTag = typeof obj.tag === 'string' ? obj.tag.toLowerCase().trim() : ''
  const tag = /^[a-z][a-z0-9-]{0,31}$/.test(rawTag) ? rawTag : 'element'

  const attributes: Record<string, string> = {}
  if (obj.attributes && typeof obj.attributes === 'object') {
    for (const [k, v] of Object.entries(obj.attributes as Record<string, unknown>)) {
      const lower = k.toLowerCase()
      if ((!lower.startsWith('aria-') && !SAFE_ATTRS.has(lower)) || typeof v !== 'string') {
        continue
      }
      attributes[lower] = lower === 'href' ? sanitizeDesignUrl(v) : scrubDesignText(v, 240)
    }
  }

  const styles: Record<string, string> = {}
  if (obj.styles && typeof obj.styles === 'object') {
    for (const [k, v] of Object.entries(obj.styles as Record<string, unknown>)) {
      if (!/^[a-zA-Z-]{1,40}$/.test(k) || typeof v !== 'string') {
        continue
      }
      styles[k] = scrubDesignText(v, 120)
    }
  }

  const src =
    obj.source && typeof obj.source === 'object' ? (obj.source as Record<string, unknown>) : null
  const source =
    src && typeof src.file === 'string' && typeof src.line === 'number'
      ? { file: scrubDesignText(src.file, 240), line: Math.max(1, Math.round(src.line)) }
      : undefined

  return {
    pageUrl: sanitizeDesignUrl(obj.pageUrl),
    tag,
    selector: scrubDesignText(obj.selector, 320),
    text: scrubDesignText(obj.text, 500),
    ...(source ? { source } : {}),
    attributes,
    styles
  }
}
