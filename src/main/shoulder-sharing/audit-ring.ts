// Original MIT clean-room implementation of ephemeral over-the-shoulder sharing for Ceruden.

import type { ShoulderAuditEntry, ShoulderAuditInput } from './types'

export const MAX_ALLOWED_SHOULDER_AUDIT_ENTRIES = 10_000
const MAX_READ_DENIED_AUDIT_ENTRIES = 50
const MAX_AUDIT_DETAIL_CHARS = 512
const SHOULDER_TOKEN_CHARS = 24
const HEX_PAIR_RE = /^[0-9a-fA-F]{2}$/
const BASE64URL_CHAR_RE = /^[A-Za-z0-9_-]$/

export type ShoulderTokenMatcher = (candidate: string) => boolean

export type ShoulderAuditRing = {
  push(input: ShoulderAuditInput, atIso: string): ShoulderAuditEntry
  entries(): readonly ShoulderAuditEntry[]
  count(): number
}

type DecodedUnit = {
  readonly raw: string
  readonly ch: string
  readonly isTokenChar: boolean
}

function toDecodedUnits(value: string, maxUnits: number): DecodedUnit[] {
  const units: DecodedUnit[] = []
  let i = 0
  while (i < value.length && units.length < maxUnits) {
    if (value[i] === '%' && i + 2 < value.length) {
      const hex = value.slice(i + 1, i + 3)
      if (HEX_PAIR_RE.test(hex)) {
        const ch = String.fromCharCode(Number.parseInt(hex, 16))
        if (BASE64URL_CHAR_RE.test(ch)) {
          units.push({ raw: value.slice(i, i + 3), ch, isTokenChar: true })
          i += 3
          continue
        }
      }
    }
    const ch = value[i]!
    units.push({ raw: ch, ch, isTokenChar: BASE64URL_CHAR_RE.test(ch) })
    i += 1
  }
  return units
}

function redactMatchedTokens(
  value: string,
  maxLen: number,
  isKnownToken: ShoulderTokenMatcher
): string {
  const units = toDecodedUnits(value, maxLen * 4 + SHOULDER_TOKEN_CHARS)
  if (units.length < SHOULDER_TOKEN_CHARS) {
    return value
  }
  let out = ''
  let i = 0
  while (i < units.length && out.length < maxLen) {
    let runOk = i + SHOULDER_TOKEN_CHARS <= units.length
    let candidate = ''
    if (runOk) {
      for (let j = 0; j < SHOULDER_TOKEN_CHARS; j++) {
        const unit = units[i + j]!
        if (!unit.isTokenChar) {
          runOk = false
          break
        }
        candidate += unit.ch
      }
    }
    if (runOk && isKnownToken(candidate)) {
      out += '<token>'
      i += SHOULDER_TOKEN_CHARS
    } else {
      out += units[i]!.raw
      i += 1
    }
  }
  return out
}

function scrubLiteralToken(value: string, token: string): string {
  if (token.length === 0) {
    return value
  }
  let out = value.replaceAll(token, '<token>')
  const encoded = encodeURIComponent(token)
  if (encoded !== token) {
    out = out.replaceAll(encoded, '<token>')
  }
  return out
}

export function sanitizeAuditText(
  value: string,
  redactToken: string | undefined,
  maxLen: number,
  extraTokens?: readonly string[],
  isKnownToken?: ShoulderTokenMatcher
): string {
  let scrubbed = redactToken ? scrubLiteralToken(value, redactToken) : value
  if (extraTokens) {
    for (const token of extraTokens) {
      scrubbed = scrubLiteralToken(scrubbed, token)
    }
  }
  if (isKnownToken) {
    scrubbed = redactMatchedTokens(scrubbed, maxLen, isKnownToken)
  }
  return scrubbed.length <= maxLen ? scrubbed : scrubbed.slice(0, maxLen)
}

type BoundedRing = {
  push(entry: ShoulderAuditEntry): void
  entries(): ShoulderAuditEntry[]
  count(): number
}

function createBoundedRing(limit: number): BoundedRing {
  const buffer = Array.from<ShoulderAuditEntry | undefined>({ length: limit })
  let head = 0
  let size = 0
  return {
    push(entry) {
      buffer[(head + size) % limit] = entry
      if (size < limit) {
        size += 1
      } else {
        head = (head + 1) % limit
      }
    },
    entries() {
      const out: ShoulderAuditEntry[] = []
      for (let i = 0; i < size; i++) {
        const item = buffer[(head + i) % limit]
        if (item !== undefined) {
          out.push(item)
        }
      }
      return out
    },
    count: () => size
  }
}

export function createShoulderAuditRing(
  capacity: number,
  isKnownToken?: ShoulderTokenMatcher
): ShoulderAuditRing {
  if (!Number.isFinite(capacity) || capacity < 1 || capacity > MAX_ALLOWED_SHOULDER_AUDIT_ENTRIES) {
    throw new RangeError(
      `maxAuditEntries must be a finite number between 1 and ${MAX_ALLOWED_SHOULDER_AUDIT_ENTRIES}`
    )
  }
  const limit = Math.floor(capacity)
  const primary = createBoundedRing(limit)
  const readDenied = createBoundedRing(Math.min(limit, MAX_READ_DENIED_AUDIT_ENTRIES))
  let nextSeq = 1

  return {
    push(input: ShoulderAuditInput, atIso: string): ShoulderAuditEntry {
      const detail =
        input.detail !== undefined
          ? sanitizeAuditText(
              input.detail,
              input.redactToken,
              MAX_AUDIT_DETAIL_CHARS,
              input.redactTokens,
              isKnownToken
            )
          : undefined
      const entry: ShoulderAuditEntry = {
        seq: nextSeq++,
        at: atIso,
        role: input.role,
        tokenId: input.tokenId,
        method: input.method,
        path: sanitizeAuditText(
          input.path,
          input.redactToken,
          256,
          input.redactTokens,
          isKnownToken
        ),
        action: sanitizeAuditText(
          input.action,
          input.redactToken,
          128,
          input.redactTokens,
          isKnownToken
        ),
        status: input.status,
        ...(detail !== undefined ? { detail } : {})
      }
      if (input.role === 'read' && input.status === 403) {
        readDenied.push(entry)
      } else {
        primary.push(entry)
      }
      return entry
    },
    entries(): readonly ShoulderAuditEntry[] {
      if (readDenied.count() === 0) {
        return primary.entries()
      }
      if (primary.count() === 0) {
        return readDenied.entries()
      }
      return [...primary.entries(), ...readDenied.entries()].sort((a, b) => a.seq - b.seq)
    },
    count: () => primary.count() + readDenied.count()
  }
}
