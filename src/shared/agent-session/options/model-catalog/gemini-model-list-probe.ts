import { stripAnsiEscapeSequences } from '../../../terminal/protocol/escape/ansi-escape-sequences'
import type { AgentSessionModelOption } from './agent-session-model-option'
import { labelFromModelId } from './model-id-label'

// Lists models without opening a session; added by Gemini CLI 0.72.0.
export const GEMINI_MODEL_LIST_ARGS = ['--list-models'] as const
export const GEMINI_MODEL_LIST_MIN_VERSION = '0.72.0'

export type GeminiListedModel = {
  id: string
  label: string
  isDefault?: boolean
}

const HEADER_RULE =
  /^[\s=+\u2500\u2501\u2550\u2502|\u253c\u252c\u2534\u251c\u2524\u250c\u2510\u2514\u2518-]+$/
const HEADER_OR_MARKER_WORDS = new Set([
  'model',
  'models',
  'name',
  'id',
  'available',
  'none',
  'error',
  'warning',
  'default',
  'current',
  'active',
  'recommended',
  'preview',
  'deprecated',
  'experimental',
  'gemini-cli',
  'up-to-date',
  'version',
  'description',
  'status',
  'provider',
  'alias',
  'aliases',
  'label',
  'context',
  'window'
])
const KNOWN_SHORT_ALIASES = new Set(['auto', 'pro', 'flash'])
const MODEL_ID_PATTERN = /^[a-z0-9](?:[a-z0-9._:/-]*[a-z0-9])?$/i
const MODEL_ID_DISTINGUISHER = /[\d./-]/
const VERSION_OR_DATE_ID = /^v?\d+(?:[._:-]\d+)*$/i
const SIZE_TAG_ID = /^\d+[kmgt]$/i
const DIAGNOSTIC_CODE_ID = /^(?:node:\d+|dep\d+)$/i
const LOG_LINE_PREFIX =
  /^(?:[a-z]*(?:error|warning)|info|debug|note|hint|tip|usage):|^(?:using|loaded)\s+cached\b|^https?:\/\//i
const LEADING_BULLET = /^[*\u2022\u25b8\u25b9\u25ba\u25e6\u2023\u2043\u2713\u2714\u2192-]\s+/
const STATUS_MARKER_INNER =
  /^(?:current|default|active|recommended|preview|deprecated|experimental)(?:\s*,\s*(?:current|default|active|recommended|preview|deprecated|experimental))*$/i
const TRAILING_PUNCTUATION = /[:.,;]$/
const DEFAULT_MARKER = /\bdefault\b/i
const WHITESPACE = /\s/

function isValidGeminiModelId(id: string): boolean {
  if (
    !MODEL_ID_PATTERN.test(id) ||
    id.includes('://') ||
    VERSION_OR_DATE_ID.test(id) ||
    SIZE_TAG_ID.test(id) ||
    DIAGNOSTIC_CODE_ID.test(id)
  ) {
    return false
  }
  const lower = id.toLowerCase()
  if (HEADER_OR_MARKER_WORDS.has(lower)) {
    return false
  }
  return MODEL_ID_DISTINGUISHER.test(id) || KNOWN_SHORT_ALIASES.has(lower)
}

function splitTrailingParen(text: string): { before: string; inner: string } | null {
  if (!text.endsWith(')')) {
    return null
  }
  const open = text.lastIndexOf('(')
  if (open <= 0 || !WHITESPACE.test(text[open - 1]!)) {
    return null
  }
  const inner = text.slice(open + 1, -1)
  if (inner.includes('(') || inner.includes(')')) {
    return null
  }
  return { before: text.slice(0, open).trimEnd(), inner }
}

function stripStatusMarker(text: string): { value: string; isDefault: boolean } {
  let current = text.trimEnd()
  let isDefault = false
  for (;;) {
    const split = splitTrailingParen(current)
    const inner = split?.inner.trim()
    if (!split || !inner || !STATUS_MARKER_INNER.test(inner)) {
      break
    }
    if (DEFAULT_MARKER.test(inner)) {
      isDefault = true
    }
    current = split.before
  }
  return { value: current.trim(), isDefault }
}

function splitDashColumn(text: string): [string, string] | null {
  for (let pos = text.indexOf('-'); pos !== -1; pos = text.indexOf('-', pos + 1)) {
    if (
      pos > 0 &&
      pos + 1 < text.length &&
      WHITESPACE.test(text[pos - 1]!) &&
      WHITESPACE.test(text[pos + 1]!)
    ) {
      return [text.slice(0, pos), text.slice(pos + 1)]
    }
  }
  return null
}

function parseStatusCell(raw: string): { isDefault: boolean } | null {
  const trimmed = raw.trim()
  const unwrapped =
    trimmed.startsWith('(') && trimmed.endsWith(')') ? trimmed.slice(1, -1).trim() : trimmed
  return unwrapped && STATUS_MARKER_INNER.test(unwrapped)
    ? { isDefault: DEFAULT_MARKER.test(unwrapped) }
    : null
}

function buildModelFromColumns(
  columns: readonly string[],
  inheritedDefault = false
): GeminiListedModel | null {
  const first = stripStatusMarker(columns[0] ?? '')
  if (!isValidGeminiModelId(first.value)) {
    return null
  }
  let isDefault = inheritedDefault || first.isDefault
  let label = ''
  for (const rawCell of columns.slice(1)) {
    const status = parseStatusCell(rawCell)
    if (status) {
      isDefault ||= status.isDefault
      continue
    }
    const stripped = stripStatusMarker(rawCell)
    isDefault ||= stripped.isDefault
    if (!label && stripped.value) {
      if (stripped.value.endsWith('…')) {
        return null
      }
      label = stripped.value
    }
  }
  return {
    id: first.value,
    label: label || labelFromModelId(first.value),
    ...(isDefault ? { isDefault } : {})
  }
}

function parseGeminiModelLine(rawLine: string): GeminiListedModel | null {
  const line = stripAnsiEscapeSequences(rawLine).trim()
  if (!line || HEADER_RULE.test(line)) {
    return null
  }
  const body = line.replace(LEADING_BULLET, '').trim()
  if (!body || body.endsWith('…') || LOG_LINE_PREFIX.test(body)) {
    return null
  }

  if (body.includes('\t')) {
    const columns = body.split('\t').map((cell) => cell.trim())
    return buildModelFromColumns(columns)
  }

  if (body.includes('|') || body.includes('\u2502')) {
    const stripped = body.replace(/^[|\u2502]+/, '').replace(/[|\u2502]+$/, '')
    const columns = stripped.split(/[|\u2502]/).map((cell) => cell.trim())
    if (columns.length > 0 && columns[0]) {
      return buildModelFromColumns(columns)
    }
    return null
  }

  const { value: withoutMarker, isDefault } = stripStatusMarker(body)

  const dashColumns = splitDashColumn(withoutMarker)
  if (dashColumns) {
    const left = stripStatusMarker(dashColumns[0])
    const right = stripStatusMarker(dashColumns[1])
    if (!isValidGeminiModelId(left.value) || !right.value || right.value.endsWith('…')) {
      return null
    }
    const rowDefault = isDefault || left.isDefault || right.isDefault
    return {
      id: left.value,
      label: right.value,
      ...(rowDefault ? { isDefault: true } : {})
    }
  }

  const spaceColumns = withoutMarker.split(/\s{2,}/)
  if (spaceColumns.length >= 2) {
    const parsed = buildModelFromColumns(spaceColumns, isDefault)
    if (parsed) {
      return parsed
    }
  }

  const parenSplit = splitTrailingParen(withoutMarker)
  if (parenSplit && parenSplit.inner.length > 0 && !WHITESPACE.test(parenSplit.inner)) {
    const left = stripStatusMarker(parenSplit.before)
    if (
      left.value &&
      isValidGeminiModelId(left.value) &&
      (!KNOWN_SHORT_ALIASES.has(left.value.toLowerCase()) ||
        !isValidGeminiModelId(parenSplit.inner))
    ) {
      const rowDefault = isDefault || left.isDefault
      return {
        id: left.value,
        label: labelFromModelId(left.value),
        ...(rowDefault ? { isDefault: true } : {})
      }
    }
    const label = parenSplit.before.trim()
    const id = parenSplit.inner
    if (!label || TRAILING_PUNCTUATION.test(label) || !isValidGeminiModelId(id)) {
      return null
    }
    return { id, label, ...(isDefault ? { isDefault } : {}) }
  }

  if (TRAILING_PUNCTUATION.test(withoutMarker) || !isValidGeminiModelId(withoutMarker)) {
    return null
  }
  return {
    id: withoutMarker,
    label: labelFromModelId(withoutMarker),
    ...(isDefault ? { isDefault } : {})
  }
}

/** Parses `gemini --list-models` output into deduplicated model entries, skipping log/header noise. */
export function parseGeminiModelList(stdout: string): GeminiListedModel[] {
  const byId = new Map<string, GeminiListedModel>()
  let hasDefault = false
  for (const rawLine of stdout.split(/\r\n|\r|\n/)) {
    const parsed = parseGeminiModelLine(rawLine)
    if (!parsed) {
      continue
    }
    const key = parsed.id.toLowerCase()
    const existing = byId.get(key)
    const claimDefault = parsed.isDefault === true && !hasDefault
    if (!existing) {
      if (claimDefault) {
        hasDefault = true
        byId.set(key, { id: parsed.id, label: parsed.label, isDefault: true })
      } else {
        byId.set(key, { id: parsed.id, label: parsed.label })
      }
    } else if (claimDefault && !existing.isDefault) {
      hasDefault = true
      byId.set(key, { ...existing, isDefault: true })
    }
  }
  return [...byId.values()]
}

/** Parses `gemini --list-models` into ACP session model options; live chats establish efforts. */
export function parseGeminiModelListing(stdout: string): AgentSessionModelOption[] {
  return parseGeminiModelList(stdout).map(({ id, label, isDefault }) => ({
    id,
    label,
    isDefault: isDefault === true,
    efforts: [],
    effortsKnown: false
  }))
}
