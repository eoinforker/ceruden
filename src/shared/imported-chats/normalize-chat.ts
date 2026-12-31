import {
  getImportedChatSourceLabel,
  IMPORTED_CHAT_LIMITS,
  type ImportedChat,
  type ImportedChatMessage,
  type ImportedChatRole,
  type ImportedChatSource
} from './types'

const USER_ROLES = new Set([
  'user',
  'human',
  'prompt',
  'question',
  'query',
  'you',
  'me',
  'customer',
  'author'
])

export const MAX_TIMESTAMP_MS = 8_640_000_000_000_000
const MAX_DATE_WRAP_DEPTH = 4

export function isValidTimestampMs(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= MAX_TIMESTAMP_MS
}

const ASSISTANT_ROLES = new Set([
  'assistant',
  'model',
  'ai',
  'bot',
  'chatgpt',
  'claude',
  'gemini',
  'bard',
  'grok',
  'perplexity',
  'answer',
  'response'
])

const SYSTEM_ROLES = new Set(['system', 'developer'])

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

export function normalizeRole(raw: unknown): ImportedChatRole | null {
  if (typeof raw !== 'string') {
    return null
  }
  const key = raw.trim().toLowerCase()
  if (USER_ROLES.has(key)) {
    return 'user'
  }
  if (ASSISTANT_ROLES.has(key)) {
    return 'assistant'
  }
  if (SYSTEM_ROLES.has(key)) {
    return 'system'
  }
  return null
}

export function normalizeTimestamp(raw: unknown): number | undefined {
  let current = raw
  for (let depth = 0; depth < MAX_DATE_WRAP_DEPTH; depth++) {
    if (!isRecord(current) || !Object.hasOwn(current, '$date')) {
      break
    }
    const dateVal = current.$date
    if (isRecord(dateVal) && Object.hasOwn(dateVal, '$numberLong')) {
      current = dateVal.$numberLong
      break
    }
    current = dateVal
  }
  if (typeof current === 'string') {
    const trimmed = current.trim()
    if (!trimmed) {
      return undefined
    }
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      current = Number(trimmed)
    } else {
      const parsed = Date.parse(trimmed)
      return isValidTimestampMs(parsed) && parsed > 0 ? parsed : undefined
    }
  }
  if (typeof current === 'number' && Number.isFinite(current) && current > 0) {
    // Distinguish Unix seconds (e.g. 1700000000.123) from milliseconds.
    const ms = current < 1e12 ? Math.round(current * 1000) : Math.round(current)
    return Math.abs(ms) <= MAX_TIMESTAMP_MS ? ms : undefined
  }
  return undefined
}

function extractPartText(part: unknown, depth: number): string {
  if (depth > 4 || part === null || part === undefined) {
    return ''
  }
  if (typeof part === 'string') {
    return part
  }
  if (!isRecord(part)) {
    return ''
  }
  const partType = typeof part.type === 'string' ? part.type.toLowerCase() : ''
  if (partType === 'thinking' || partType === 'tool_use' || partType === 'tool_result') {
    return ''
  }
  if (typeof part.text === 'string') {
    return part.text
  }
  if (isRecord(part.text) && typeof part.text.value === 'string') {
    return part.text.value
  }
  if (typeof part.value === 'string') {
    return part.value
  }
  if (typeof part.content === 'string') {
    return part.content
  }
  if (typeof part.transcript === 'string') {
    return part.transcript
  }
  if (Array.isArray(part.parts)) {
    return extractTextContent(part.parts, depth + 1)
  }
  return ''
}

export function extractTextContent(raw: unknown, depth = 0): string {
  if (depth > 4 || raw === null || raw === undefined) {
    return ''
  }
  if (typeof raw === 'string') {
    return raw
  }
  if (Array.isArray(raw)) {
    const segments: string[] = []
    for (const item of raw) {
      const text = extractPartText(item, depth + 1).trim()
      if (text) {
        segments.push(text)
      }
    }
    return segments.join('\n\n')
  }
  if (isRecord(raw)) {
    if (Array.isArray(raw.parts)) {
      const fromParts = extractTextContent(raw.parts, depth + 1)
      if (fromParts) {
        return fromParts
      }
    }
    if (typeof raw.text === 'string') {
      return raw.text
    }
    if (typeof raw.content === 'string') {
      return raw.content
    }
    if (typeof raw.result === 'string') {
      return raw.result
    }
    if (typeof raw.value === 'string') {
      return raw.value
    }
  }
  return ''
}

export function clipInline(text: string, maxChars: number): string {
  const collapsed = text.replace(/\s+/g, ' ').trim()
  if (collapsed.length <= maxChars) {
    return collapsed
  }
  return `${collapsed.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`
}

export function deriveTitle(
  explicit: unknown,
  messages: readonly ImportedChatMessage[],
  fallback: string
): string {
  if (typeof explicit === 'string') {
    const cleaned = clipInline(explicit, IMPORTED_CHAT_LIMITS.maxTitleChars)
    if (cleaned && cleaned.toLowerCase() !== 'new chat') {
      return cleaned
    }
  }
  const firstUser = messages.find((message) => message.role === 'user' && message.text.trim())
  const candidate = firstUser ?? messages.find((message) => message.text.trim())
  if (candidate) {
    const firstLine = candidate.text.split(/\r?\n/, 1)[0] ?? candidate.text
    const cleaned = clipInline(firstLine, IMPORTED_CHAT_LIMITS.maxTitleChars)
    if (cleaned) {
      return cleaned
    }
  }
  return fallback
}

export function canonicalHashPayload(
  chat: Pick<ImportedChat, 'source' | 'title' | 'messages'>
): string {
  const lines = [chat.source, chat.title.trim()]
  for (const message of chat.messages) {
    lines.push(`${message.role}\u001f${message.text.replace(/\r\n/g, '\n').trim()}`)
  }
  return lines.join('\u001e')
}

/** Deterministic two-lane 32-bit FNV-1a hex fingerprint for zero-Node shared parsing. */
export function computeFallbackContentHash(payload: string): string {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < payload.length; i++) {
    const code = payload.charCodeAt(i)
    h1 ^= code & 0xff
    h1 = Math.imul(h1, 0x01000193)
    h2 ^= (code >>> 8) ^ (i & 0xff)
    h2 = Math.imul(h2, 0x85ebca6b)
  }
  return `fnv1a64:${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`
}

export function readOptionalString(raw: unknown): string | undefined {
  if (typeof raw !== 'string') {
    return undefined
  }
  const trimmed = raw.trim()
  return trimmed ? trimmed : undefined
}

export function buildImportedChat(input: {
  id?: unknown
  source: ImportedChatSource
  title?: unknown
  model?: unknown
  createdAt?: unknown
  updatedAt?: unknown
  messages: ImportedChatMessage[]
  now: number
  index: number
}): ImportedChat | null {
  const cleaned = input.messages
    .map((message) => ({
      role: message.role,
      text: message.text.replace(/\r\n/g, '\n').trim(),
      ...(isValidTimestampMs(message.timestamp) ? { timestamp: message.timestamp } : {})
    }))
    .filter((message) => message.text.length > 0)
  const capped =
    cleaned.length > IMPORTED_CHAT_LIMITS.maxMessagesPerChat
      ? cleaned.slice(-IMPORTED_CHAT_LIMITS.maxMessagesPerChat)
      : cleaned
  if (capped.length === 0) {
    return null
  }
  const sourceLabel = getImportedChatSourceLabel(input.source)
  const title = deriveTitle(input.title, capped, `Imported ${sourceLabel} chat`)
  const firstMsgTs = capped.find((message) => message.timestamp !== undefined)?.timestamp
  const lastMsgTs = capped
    .toReversed()
    .find((message) => message.timestamp !== undefined)?.timestamp
  const safeNow = isValidTimestampMs(input.now) ? Math.round(input.now) : Date.now()
  const createdAt = normalizeTimestamp(input.createdAt) ?? firstMsgTs ?? safeNow
  const updatedAt = normalizeTimestamp(input.updatedAt) ?? lastMsgTs ?? createdAt
  const model = readOptionalString(input.model)
  const payload = canonicalHashPayload({ source: input.source, title, messages: capped })
  const contentHash = computeFallbackContentHash(payload)
  const rawId = readOptionalString(input.id)
  const id = rawId ?? `${input.source}-${input.index + 1}-${contentHash.slice(-8)}`
  return {
    id,
    source: input.source,
    sourceLabel,
    title,
    ...(model ? { model } : {}),
    createdAt,
    updatedAt: Math.max(createdAt, updatedAt),
    messages: capped,
    contentHash
  }
}

export function tryParseJson(raw: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(raw) }
  } catch {
    return { ok: false }
  }
}

export function fileNameStem(fileName: string | undefined): string | undefined {
  if (!fileName) {
    return undefined
  }
  const base = fileName.split(/[\\/]/).pop() ?? fileName
  const dot = base.lastIndexOf('.')
  const stem = dot > 0 ? base.slice(0, dot) : base
  const cleaned = stem.replace(/[_-]+/g, ' ').trim()
  return cleaned || undefined
}
