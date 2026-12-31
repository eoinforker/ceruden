// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import * as crypto from 'node:crypto'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'
import { FORBIDDEN_KEYS } from './contracts'
import { isPlainRecord, ownProp, ownRecord, ownString, scrubSecurityLine } from './scrub-and-guards'
import { parseSecuritySeverityScore } from './sarif-levels'

export function readMessageText(obj: Record<string, unknown> | undefined): string | undefined {
  if (!obj) {
    return undefined
  }
  return ownString(obj, 'text') ?? ownString(obj, 'markdown')
}

export function stripFileSchemeToPosix(raw: string): string {
  const trimmed = raw.trim().replace(/[?#].*$/, '')
  if (/^file:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed)
      if (!parsed.hostname || parsed.hostname.toLowerCase() === 'localhost') {
        return fileURLToPath(parsed).replaceAll('\\', '/')
      }
    } catch {
      // Fall through to simple prefix strip for malformed/relative `file://` URIs.
    }
    return trimmed.replace(/^file:\/\/(?:localhost)?/i, '').replaceAll('\\', '/')
  }
  return trimmed.replaceAll('\\', '/')
}

function stripAsciiControls(value: string): string {
  let out = ''
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    if (code >= 0x20 && code !== 0x7f) {
      out += value[i]!
    }
  }
  return out
}

export function sanitizeArtifactUri(rawUri: unknown, baseUris?: readonly string[]): string {
  if (typeof rawUri !== 'string') {
    return 'unknown'
  }
  const noNulls = stripAsciiControls(rawUri).trim()
  if (!noNulls) {
    return 'unknown'
  }

  // Reject non-file URI schemes (while allowing Windows drive prefixes like `C:\...`).
  if (
    /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(noNulls) &&
    !/^file:\/\//i.test(noNulls) &&
    !/^[a-zA-Z]:[\\/]/.test(noNulls)
  ) {
    return 'unknown'
  }

  let candidate = stripFileSchemeToPosix(noNulls)
  try {
    candidate = decodeURIComponent(candidate)
  } catch {
    // Keep original when percent-encoding is malformed.
  }
  candidate = stripAsciiControls(candidate).replaceAll('\\', '/')

  if (baseUris) {
    for (const base of baseUris) {
      if (!base) {
        continue
      }
      const normalizedBase = base.endsWith('/') ? base : `${base}/`
      if (candidate.startsWith(normalizedBase)) {
        candidate = candidate.slice(normalizedBase.length)
        break
      }
    }
  }

  candidate = candidate.replace(/^%SRCROOT%\//i, '').replace(/^[a-zA-Z]:\//, '')
  const hadLeadingSlash = candidate.startsWith('/')
  const stripped = candidate.replace(/^\/+/, '')
  if (!stripped) {
    return 'unknown'
  }

  const normalized = path.posix.normalize(stripped)
  if (
    normalized === '.' ||
    normalized === '..' ||
    normalized.startsWith('../') ||
    normalized.split('/').includes('..')
  ) {
    return 'unknown'
  }

  const finalPath = hadLeadingSlash ? normalized.replace(/^\/+/, '') : normalized
  const scrubbed = scrubSecurityLine(finalPath, 300)
  return scrubbed || 'unknown'
}

export function collectTagsAndCwe(
  tagSources: readonly unknown[],
  cweSources: readonly unknown[] = []
): {
  tags: string[]
  cwe: string[]
} {
  const tags: string[] = []
  const seenTags = new Set<string>()
  const cweSet = new Set<string>()

  const recordCwe = (text: string): void => {
    const match = /(?:^|[^a-z0-9])cwe[-_]?0*(\d+)\b/i.exec(text)
    if (match?.[1]) {
      cweSet.add(`CWE-${match[1]}`)
    }
  }

  for (const source of tagSources) {
    if (!Array.isArray(source)) {
      continue
    }
    for (const item of source) {
      if (typeof item !== 'string') {
        continue
      }
      const clean = scrubSecurityLine(item, 60)
      if (!clean || clean === '[redacted]') {
        continue
      }
      recordCwe(clean)
      const key = clean.toLowerCase()
      if (!seenTags.has(key) && tags.length < 24) {
        seenTags.add(key)
        tags.push(clean)
      }
    }
  }

  for (const source of cweSources) {
    if (!Array.isArray(source)) {
      continue
    }
    for (const item of source) {
      if (typeof item === 'string') {
        recordCwe(item)
      }
    }
  }

  return { tags, cwe: [...cweSet].sort() }
}

export function makeFindingId(
  source: string,
  ruleId: string,
  file: string,
  startLine: number | undefined,
  index: number
): string {
  const digest = crypto
    .createHash('sha256')
    .update(`${source}\0${ruleId}\0${file}\0${startLine ?? 0}\0${index}`)
    .digest('hex')
    .slice(0, 16)
  return `vf_${digest}`
}

export type ParsedRule = {
  readonly id: string
  readonly name?: string
  readonly shortDescription?: string
  readonly fullDescription?: string
  readonly help?: string
  readonly defaultLevel?: string
  readonly securitySeverityScore?: number
  readonly remediation?: string
  readonly precision?: string
  readonly confidence?: string
  readonly category?: string
  readonly tags?: unknown
}

export function parseRule(raw: unknown): ParsedRule | null {
  if (!isPlainRecord(raw)) {
    return null
  }
  const id = ownString(raw, 'id')
  if (!id || FORBIDDEN_KEYS.has(id)) {
    return null
  }
  const props = ownRecord(raw, 'properties')
  const defaultConfig = ownRecord(raw, 'defaultConfiguration')
  return {
    id,
    name: ownString(raw, 'name'),
    shortDescription: readMessageText(ownRecord(raw, 'shortDescription')),
    fullDescription: readMessageText(ownRecord(raw, 'fullDescription')),
    help: readMessageText(ownRecord(raw, 'help')),
    defaultLevel: defaultConfig ? ownString(defaultConfig, 'level') : undefined,
    securitySeverityScore: props
      ? parseSecuritySeverityScore(ownProp(props, 'security-severity'))
      : undefined,
    remediation: props ? ownString(props, 'remediation') : undefined,
    precision: props ? ownString(props, 'precision') : undefined,
    confidence: props ? ownString(props, 'confidence') : undefined,
    category: props ? ownString(props, 'category') : undefined,
    tags: props ? ownProp(props, 'tags') : undefined
  }
}
