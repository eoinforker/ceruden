// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import { HEX_COLOR_RE, hexToRgb, parseDtcgColorObjectToHex, rgbToHex } from './wcag-contrast'

export type FlatToken = {
  readonly path: string
  readonly type?: string
  readonly value: unknown
}

const MAX_DTCG_DEPTH = 64

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

export function flattenDtcg(
  node: Record<string, unknown>,
  prefix: string[],
  inheritedType: string | undefined,
  out: FlatToken[],
  seen = new WeakSet<object>(),
  depth = 0
): void {
  if (!isPlainRecord(node) || depth > MAX_DTCG_DEPTH || seen.has(node)) {
    return
  }
  seen.add(node)
  const groupType = typeof node.$type === 'string' ? node.$type : inheritedType
  if (Object.hasOwn(node, '$value')) {
    out.push({ path: prefix.join('.'), type: groupType, value: node.$value })
    return
  }
  for (const [key, val] of Object.entries(node)) {
    if (key.startsWith('$') || !isPlainRecord(val)) {
      continue
    }
    flattenDtcg(val, [...prefix, key], groupType, out, seen, depth + 1)
  }
}

const GENERIC_FG_PREFIXES = new Set([
  'base',
  'default',
  'body',
  'main',
  'dark',
  'light',
  'color',
  'clr',
  'theme',
  'ui',
  'app',
  'page'
])
const ROLE_FG_SUFFIX_RE = /^([a-z0-9][a-z0-9-]*)[-_](?:fg|foreground|ink|text)$/i
const ROLE_ON_FG_RE = /^on[-_]([a-z0-9][a-z0-9-]*)$/i
const SEMANTIC_FG_NAME_RE = /(?:^|[-_])(?:ink|fg|foreground|text)(?:$|[-_])/i
const SEMANTIC_FG_EXCLUDE_RE =
  /(?:^|[-_])(?:bg|background|surface|paper|card|canvas|inverse|inverted|disabled|placeholder)(?:$|[-_])/i
const SEMANTIC_BG_NAME_RE = /(?:^|[-_])(?:bg|background|surface|paper|card|canvas)(?:$|[-_])/i
const SEMANTIC_BG_EXCLUDE_RE =
  /(?:^|[-_])(?:ink|fg|foreground|text|border|ring|hover|active|overlay|backdrop|shadow|accent|danger|error|warn|warning|success|info|primary|secondary|brand|cta|inverse|inverted)(?:$|[-_])/i

export function detectTokenThemeScope(tokenPath: string): 'dark' | 'light' | 'default' {
  const segments = tokenPath.toLowerCase().split(/[._-]+/)
  if (segments.includes('dark')) {
    return 'dark'
  }
  if (segments.includes('light')) {
    return 'light'
  }
  return 'default'
}

function normalizeLeafName(tokenPath: string): string {
  const rawLeaf = (tokenPath.split('.').pop() ?? tokenPath)
    .replace(/^--+/, '')
    .toLowerCase()
    .replace(/_/g, '-')
  return rawLeaf.replace(/^(?:color|clr)-/, '').replace(/^(?:dark|light)-/, '')
}

type SemanticContrastClassification =
  | { readonly kind: 'generic_fg' }
  | { readonly kind: 'generic_bg' }
  | { readonly kind: 'role_fg'; readonly role: string }
  | null

function classifySemanticContrastRole(tokenPath: string): SemanticContrastClassification {
  const leaf = normalizeLeafName(tokenPath)
  if (!leaf) {
    return null
  }

  const onMatch = ROLE_ON_FG_RE.exec(leaf)
  if (onMatch) {
    const role = onMatch[1]!
    if (
      role === 'bg' ||
      role === 'background' ||
      role === 'surface' ||
      role === 'paper' ||
      role === 'card'
    ) {
      return { kind: 'generic_fg' }
    }
    return { kind: 'role_fg', role }
  }

  const roleFgMatch = ROLE_FG_SUFFIX_RE.exec(leaf)
  if (roleFgMatch && !SEMANTIC_FG_EXCLUDE_RE.test(leaf)) {
    const prefix = roleFgMatch[1]!
    if (!GENERIC_FG_PREFIXES.has(prefix)) {
      return { kind: 'role_fg', role: prefix }
    }
    return { kind: 'generic_fg' }
  }

  if (SEMANTIC_FG_NAME_RE.test(leaf) && !SEMANTIC_FG_EXCLUDE_RE.test(leaf)) {
    return { kind: 'generic_fg' }
  }
  if (SEMANTIC_BG_NAME_RE.test(leaf) && !SEMANTIC_BG_EXCLUDE_RE.test(leaf)) {
    return { kind: 'generic_bg' }
  }
  return null
}

function matchesRoleBackground(tokenPath: string, role: string): boolean {
  const leaf = normalizeLeafName(tokenPath)
  return (
    leaf === role ||
    leaf === `${role}-bg` ||
    leaf === `${role}-background` ||
    leaf === `${role}-surface` ||
    leaf === `bg-${role}` ||
    leaf === `surface-${role}`
  )
}

export function inferSemanticContrastPairs(
  entries: readonly { readonly id: string; readonly scope: string }[],
  maxPairs = 24
): { readonly foreground: string; readonly background: string }[] {
  const genericFgs: { id: string; scope: string }[] = []
  const genericBgs: { id: string; scope: string }[] = []
  const roleFgs: { id: string; scope: string; role: string }[] = []

  for (const entry of entries) {
    const cls = classifySemanticContrastRole(entry.id)
    if (!cls) {
      continue
    }
    if (cls.kind === 'generic_fg') {
      genericFgs.push(entry)
    } else if (cls.kind === 'generic_bg') {
      genericBgs.push(entry)
    } else if (cls.kind === 'role_fg') {
      roleFgs.push({ ...entry, role: cls.role })
    }
  }

  const pairs: { foreground: string; background: string }[] = []
  const seen = new Set<string>()
  const pushPair = (foreground: string, background: string) => {
    if (pairs.length >= maxPairs || foreground === background) {
      return
    }
    const key = `${foreground}::${background}`
    if (seen.has(key)) {
      return
    }
    seen.add(key)
    pairs.push({ foreground, background })
  }

  for (const fg of genericFgs) {
    for (const bg of genericBgs) {
      if (fg.scope !== bg.scope) {
        continue
      }
      pushPair(fg.id, bg.id)
    }
  }

  for (const fg of roleFgs) {
    for (const candidate of entries) {
      if (fg.scope !== candidate.scope || fg.id === candidate.id) {
        continue
      }
      if (matchesRoleBackground(candidate.id, fg.role)) {
        pushPair(fg.id, candidate.id)
      }
    }
  }

  return pairs
}

export function resolveColorHexValue(resolved: unknown): string | null {
  if (typeof resolved === 'string') {
    if (!HEX_COLOR_RE.test(resolved.trim())) {
      return null
    }
    const rgb = hexToRgb(resolved.trim())
    return rgb ? rgbToHex(rgb) : null
  }
  return parseDtcgColorObjectToHex(resolved)
}
