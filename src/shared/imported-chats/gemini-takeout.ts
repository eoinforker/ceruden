import { stripHtmlBounded, toAsciiLowerCase } from './html-text'
import { buildImportedChat, isRecord, normalizeTimestamp } from './normalize-chat'
import {
  IMPORTED_CHAT_LIMITS,
  type ImportedChat,
  type ImportedChatMessage,
  type ParseImportedChatsResult
} from './types'

export { stripHtmlBounded }

const PROMPT_PREFIX_RE = /^(?:prompted|asked|sent)\s+/i

function isGeminiActivityEntry(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value) || typeof value.title !== 'string') {
    return false
  }
  const header = typeof value.header === 'string' ? value.header.toLowerCase() : ''
  const products = Array.isArray(value.products)
    ? value.products
        .filter((item): item is string => typeof item === 'string')
        .join(' ')
        .toLowerCase()
    : ''
  return (
    header.includes('gemini') ||
    header.includes('bard') ||
    products.includes('gemini') ||
    products.includes('bard') ||
    (Array.isArray(value.safeHtmlItem) && PROMPT_PREFIX_RE.test(value.title))
  )
}

export function isGeminiTakeoutJson(data: unknown): boolean {
  return Array.isArray(data) && data.some(isGeminiActivityEntry)
}

export function isGeminiTakeoutHtml(text: string): boolean {
  const sample = text.slice(0, 16_384).toLowerCase()
  const looksHtml =
    sample.includes('<!doctype html') || sample.includes('<html') || sample.includes('outer-cell')
  if (!looksHtml) {
    return false
  }
  return (
    sample.includes('outer-cell') ||
    sample.includes('gemini apps') ||
    sample.includes('content-cell') ||
    sample.includes('my activity')
  )
}

export function parseGeminiTakeoutJson(
  data: unknown,
  options: { maxConversations?: number; now?: number } = {}
): ParseImportedChatsResult {
  const maxConversations = options.maxConversations ?? IMPORTED_CHAT_LIMITS.maxConversations
  const now = options.now ?? Date.now()
  const items = Array.isArray(data) ? data : []
  const chats: ImportedChat[] = []
  const errors: string[] = []
  let truncated = false

  for (let i = 0; i < items.length; i++) {
    const entry = items[i]
    if (!isRecord(entry) || typeof entry.title !== 'string') {
      continue
    }
    if (chats.length >= maxConversations) {
      truncated = true
      break
    }
    const prompt = entry.title.replace(PROMPT_PREFIX_RE, '').trim()
    const timestamp = normalizeTimestamp(entry.time)
    const messages: ImportedChatMessage[] = []
    if (prompt) {
      messages.push({
        role: 'user',
        text: prompt,
        ...(timestamp !== undefined ? { timestamp } : {})
      })
    }
    if (Array.isArray(entry.safeHtmlItem)) {
      const replyParts: string[] = []
      for (const htmlItem of entry.safeHtmlItem) {
        if (isRecord(htmlItem) && typeof htmlItem.html === 'string') {
          const stripped = stripHtmlBounded(htmlItem.html)
          if (stripped) {
            replyParts.push(stripped)
          }
        }
      }
      const reply = replyParts.join('\n\n').trim()
      if (reply) {
        messages.push({
          role: 'assistant',
          text: reply,
          ...(timestamp !== undefined ? { timestamp } : {})
        })
      }
    }
    const chat = buildImportedChat({
      source: 'gemini',
      title: prompt,
      createdAt: timestamp,
      updatedAt: timestamp,
      messages,
      now,
      index: i
    })
    if (chat) {
      chats.push(chat)
    }
  }
  if (chats.length === 0 && items.length > 0) {
    errors.push('No readable Gemini Takeout entries found.')
  }
  return { chats, detectedSource: 'gemini', errors, truncated }
}

function findLastOpenDivAtOrAfter(lower: string, from: number, minIndex: number): number {
  const start = Math.min(from, lower.length - 4)
  for (let i = start; i >= minIndex; i--) {
    if (
      lower.charCodeAt(i) === 0x3c /* < */ &&
      lower.charCodeAt(i + 1) === 0x64 /* d */ &&
      lower.charCodeAt(i + 2) === 0x69 /* i */ &&
      lower.charCodeAt(i + 3) === 0x76 /* v */
    ) {
      return i
    }
  }
  return -1
}

function hasClosingAngleBetween(lower: string, from: number, to: number): boolean {
  for (let i = from; i < to; i++) {
    if (lower.charCodeAt(i) === 0x3e /* > */) {
      return true
    }
  }
  return false
}

function findNextOuterCellDiv(
  lower: string,
  from: number,
  minDivIndex: number
): { divStart: number; markerEnd: number } | null {
  const marker = 'outer-cell'
  let search = from
  let floor = minDivIndex
  while (search < lower.length) {
    const start = lower.indexOf(marker, search)
    if (start === -1) {
      return null
    }
    const markerEnd = start + marker.length
    const openDiv = findLastOpenDivAtOrAfter(lower, start, floor)
    if (
      openDiv !== -1 &&
      openDiv + 4 < start &&
      lower.charCodeAt(openDiv + 4) <= 0x20 &&
      !hasClosingAngleBetween(lower, openDiv + 4, start)
    ) {
      return { divStart: openDiv, markerEnd }
    }
    floor = markerEnd
    search = markerEnd
  }
  return null
}

function parseTakeoutCellText(blockText: string): {
  prompt: string
  reply: string
  timestamp?: number
} | null {
  const lines = blockText
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
  const promptIdx = lines.findIndex((line) => PROMPT_PREFIX_RE.test(line))
  if (promptIdx === -1) {
    return null
  }
  const prompt = lines[promptIdx].replace(PROMPT_PREFIX_RE, '').trim()
  const bodyLines: string[] = []
  let timestamp: number | undefined
  for (let i = promptIdx + 1; i < lines.length; i++) {
    const line = lines[i]
    if (/^(?:Products|Details):?$/i.test(line) || /^Gemini Apps$/i.test(line)) {
      break
    }
    if (timestamp === undefined && /\b\d{4}\b/.test(line) && /\d{1,2}:\d{2}/.test(line)) {
      const parsed = normalizeTimestamp(line.replace(/\u202f/g, ' '))
      if (parsed !== undefined) {
        timestamp = parsed
        continue
      }
    }
    bodyLines.push(line)
  }
  return { prompt, reply: bodyLines.join('\n').trim(), timestamp }
}

export function parseGeminiTakeoutHtml(
  html: string,
  options: { maxConversations?: number; now?: number } = {}
): ParseImportedChatsResult {
  const maxConversations = options.maxConversations ?? IMPORTED_CHAT_LIMITS.maxConversations
  const now = options.now ?? Date.now()
  const lower = toAsciiLowerCase(html)
  const chats: ImportedChat[] = []
  const errors: string[] = []
  let truncated = false
  let cell = findNextOuterCellDiv(lower, 0, 0)
  let i = 0

  while (cell !== null) {
    const next = findNextOuterCellDiv(lower, cell.markerEnd, cell.markerEnd)
    const block = html.slice(cell.divStart, next ? next.divStart : html.length)
    cell = next
    const text = stripHtmlBounded(block)
    const parsed = parseTakeoutCellText(text)
    if (!parsed || !parsed.prompt) {
      i++
      continue
    }
    if (chats.length >= maxConversations) {
      truncated = true
      break
    }
    const messages: ImportedChatMessage[] = [
      {
        role: 'user',
        text: parsed.prompt,
        ...(parsed.timestamp !== undefined ? { timestamp: parsed.timestamp } : {})
      }
    ]
    if (parsed.reply) {
      messages.push({
        role: 'assistant',
        text: parsed.reply,
        ...(parsed.timestamp !== undefined ? { timestamp: parsed.timestamp } : {})
      })
    }
    const chat = buildImportedChat({
      source: 'gemini',
      title: parsed.prompt,
      createdAt: parsed.timestamp,
      updatedAt: parsed.timestamp,
      messages,
      now,
      index: i
    })
    if (chat) {
      chats.push(chat)
    }
    i++
  }
  if (chats.length === 0) {
    errors.push('No readable Gemini Takeout HTML entries found.')
  }
  return { chats, detectedSource: 'gemini', errors, truncated }
}
