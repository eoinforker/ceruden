// Adapted from nexu-io/open-design (Apache-2.0). Copyright 2026 Open Design contributors.
// Modified for Ceruden (2026): adapted to Electron webview / React 19 / Tailwind v4 tokens.
// See resources/licenses/open-design/LICENSE for full license text.

import { isManualEditStyleProp, type ManualEditStyles } from './types'

const MAX_CSS_VALUE_LENGTH = 400
const MAX_SELECTOR_LENGTH = 300

const FORBIDDEN_CSS_VALUE_PATTERN =
  /<\s*\/?\s*(?:style|script)|expression\s*\(|javascript\s*:|vbscript\s*:|data\s*:\s*text\/html|-moz-binding|behavior\s*:|@import|\/\*|\*\/|[;{}<>\\]|\u2028|\u2029/i

const FORBIDDEN_CSS_FUNC_PATTERN =
  /(?:^|[^a-z0-9_-])(?:url|src|(?:-webkit-)?image-set|(?:-webkit-)?cross-fade)\s*\(/i

const FORBIDDEN_SELECTOR_PATTERN = /<\s*\/?\s*style|[{};<\\]|\/\*|\*\/|\u2028|\u2029/i

function stripControlChars(value: string): string {
  let out = ''
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    if (code >= 0x20 && code !== 0x7f) {
      out += value[i]
    }
  }
  return out
}

function hasControlChar(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) {
      return true
    }
  }
  return false
}

export function camelToKebab(value: string): string {
  return value.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`)
}

export function escapeCssAttrValue(value: string): string {
  return stripControlChars(value).replace(/[<>]/g, '').replace(/\\/g, '\\\\').replace(/"/g, '\\"')
}

function hasBalancedDelimiters(value: string): boolean {
  const stack: ('(' | '[')[] = []
  let quote: '"' | "'" | null = null
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i]
    if (ch === '\\') {
      return false
    }
    if (quote) {
      if (ch === quote) {
        quote = null
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
    } else if (ch === '(' || ch === '[') {
      stack.push(ch)
    } else if (ch === ')' || ch === ']') {
      const expected = ch === ')' ? '(' : '['
      if (stack.pop() !== expected) {
        return false
      }
    }
  }
  return quote === null && stack.length === 0
}

/** Strictly sanitize a CSS declaration value against style-breakout and script injection. */
export function sanitizeCssValue(raw: string): string | null {
  if (typeof raw !== 'string') {
    return null
  }
  const trimmed = stripControlChars(raw).trim()
  if (trimmed === '' || trimmed.length > MAX_CSS_VALUE_LENGTH) {
    return null
  }
  if (FORBIDDEN_CSS_VALUE_PATTERN.test(trimmed) || FORBIDDEN_CSS_FUNC_PATTERN.test(trimmed)) {
    return null
  }
  if (!hasBalancedDelimiters(trimmed)) {
    return null
  }
  return trimmed
}

export function sanitizeCssSelector(raw: string): string | null {
  if (typeof raw !== 'string') {
    return null
  }
  const trimmed = raw.trim()
  if (trimmed === '' || trimmed.length > MAX_SELECTOR_LENGTH || trimmed.startsWith('@')) {
    return null
  }
  if (
    hasControlChar(trimmed) ||
    FORBIDDEN_SELECTOR_PATTERN.test(trimmed) ||
    !hasBalancedDelimiters(trimmed)
  ) {
    return null
  }
  return trimmed
}

export function sanitizeStyleMap(styles: Partial<ManualEditStyles>): Partial<ManualEditStyles> {
  const cleaned: Partial<ManualEditStyles> = {}
  for (const [key, value] of Object.entries(styles)) {
    if (!isManualEditStyleProp(key) || typeof value !== 'string') {
      continue
    }
    if (value.trim() === '') {
      cleaned[key] = ''
      continue
    }
    const safe = sanitizeCssValue(value)
    if (safe !== null) {
      cleaned[key] = safe
    }
  }
  return cleaned
}
