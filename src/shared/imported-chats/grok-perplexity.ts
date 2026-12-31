import {
  buildImportedChat,
  extractTextContent,
  isRecord,
  normalizeRole,
  normalizeTimestamp,
  readOptionalString,
  tryParseJson
} from './normalize-chat'
import {
  IMPORTED_CHAT_LIMITS,
  type ImportedChat,
  type ImportedChatMessage,
  type ParseImportedChatsResult
} from './types'

function isGrokEntry(value: unknown): value is Record<string, unknown> {
  return (
    isRecord(value) &&
    ((isRecord(value.conversation) && Array.isArray(value.responses)) ||
      (Array.isArray(value.responses) &&
        value.responses.some(
          (item) => isRecord(item) && (isRecord(item.response) || 'sender' in item)
        )))
  )
}

export function isGrokPayload(data: unknown): boolean {
  if (isGrokEntry(data)) {
    return true
  }
  if (Array.isArray(data)) {
    return data.some(isGrokEntry)
  }
  if (isRecord(data) && Array.isArray(data.conversations)) {
    return data.conversations.some(isGrokEntry)
  }
  return false
}

export function parseGrokJson(
  data: unknown,
  options: { maxConversations?: number; now?: number } = {}
): ParseImportedChatsResult {
  const maxConversations = options.maxConversations ?? IMPORTED_CHAT_LIMITS.maxConversations
  const now = options.now ?? Date.now()
  const rawItems = Array.isArray(data)
    ? data
    : isRecord(data) && Array.isArray(data.conversations)
      ? data.conversations
      : isRecord(data)
        ? [data]
        : []
  const chats: ImportedChat[] = []
  const errors: string[] = []
  let truncated = false

  for (let i = 0; i < rawItems.length; i++) {
    const item = rawItems[i]
    if (!isRecord(item)) {
      continue
    }
    if (chats.length >= maxConversations) {
      truncated = true
      break
    }
    const meta = isRecord(item.conversation) ? item.conversation : item
    const responses = Array.isArray(item.responses) ? item.responses : []
    const messages: ImportedChatMessage[] = []
    let model = readOptionalString(meta.model)
    for (const rawResp of responses) {
      const resp = isRecord(rawResp) && isRecord(rawResp.response) ? rawResp.response : rawResp
      if (!isRecord(resp)) {
        continue
      }
      const role = normalizeRole(resp.sender ?? resp.role ?? resp.author)
      if (!role) {
        continue
      }
      const text = extractTextContent(resp.message ?? resp.text ?? resp.content).trim()
      if (!text) {
        continue
      }
      if (role === 'assistant') {
        model = readOptionalString(resp.model) ?? model
      }
      const timestamp = normalizeTimestamp(resp.create_time ?? resp.created_at ?? resp.timestamp)
      messages.push({ role, text, ...(timestamp !== undefined ? { timestamp } : {}) })
    }
    const chat = buildImportedChat({
      id: meta.id ?? meta._id,
      source: 'grok',
      title: meta.title,
      model,
      createdAt: meta.create_time ?? meta.created_at,
      updatedAt: meta.modify_time ?? meta.updated_at,
      messages,
      now,
      index: i
    })
    if (chat) {
      chats.push(chat)
    }
  }
  if (chats.length === 0 && rawItems.length > 0) {
    errors.push('No readable Grok conversations found.')
  }
  return { chats, detectedSource: 'grok', errors, truncated }
}

function isPerplexityThread(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) {
    return false
  }
  if (typeof value.query_str === 'string') {
    return true
  }
  if (Array.isArray(value.entries) && value.entries.some((e) => isRecord(e) && 'query_str' in e)) {
    return true
  }
  if (typeof value.url === 'string' && value.url.toLowerCase().includes('perplexity.ai')) {
    return Array.isArray(value.messages) || Array.isArray(value.entries)
  }
  return false
}

export function isPerplexityPayload(data: unknown): boolean {
  if (isPerplexityThread(data)) {
    return true
  }
  if (Array.isArray(data)) {
    return data.some(isPerplexityThread)
  }
  if (isRecord(data) && Array.isArray(data.threads)) {
    return data.threads.some(isPerplexityThread)
  }
  return false
}

function extractPerplexityAnswer(entry: Record<string, unknown>): string {
  if (Array.isArray(entry.blocks)) {
    const parts: string[] = []
    for (const block of entry.blocks) {
      if (!isRecord(block)) {
        continue
      }
      if (isRecord(block.markdown_block) && typeof block.markdown_block.answer === 'string') {
        parts.push(block.markdown_block.answer)
      }
    }
    const joined = parts.join('\n\n').trim()
    if (joined) {
      return joined
    }
  }
  if (typeof entry.answer === 'string' && entry.answer.trim()) {
    return entry.answer.trim()
  }
  if (typeof entry.text === 'string') {
    const trimmed = entry.text.trim()
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      const parsed = tryParseJson(trimmed)
      if (parsed.ok && isRecord(parsed.value) && typeof parsed.value.answer === 'string') {
        return parsed.value.answer.trim()
      }
    }
    return trimmed
  }
  return extractTextContent(entry.response ?? entry.content).trim()
}

export function parsePerplexityJson(
  data: unknown,
  options: { maxConversations?: number; now?: number } = {}
): ParseImportedChatsResult {
  const maxConversations = options.maxConversations ?? IMPORTED_CHAT_LIMITS.maxConversations
  const now = options.now ?? Date.now()
  const threads = Array.isArray(data)
    ? data
    : isRecord(data) && Array.isArray(data.threads)
      ? data.threads
      : isRecord(data)
        ? [data]
        : []
  const chats: ImportedChat[] = []
  const errors: string[] = []
  let truncated = false

  for (let i = 0; i < threads.length; i++) {
    const thread = threads[i]
    if (!isRecord(thread)) {
      continue
    }
    if (chats.length >= maxConversations) {
      truncated = true
      break
    }
    const messages: ImportedChatMessage[] = []
    let model = readOptionalString(thread.display_model ?? thread.model)
    const entries = Array.isArray(thread.entries)
      ? thread.entries
      : typeof thread.query_str === 'string'
        ? [thread]
        : []
    if (entries.length > 0) {
      for (const rawEntry of entries) {
        if (!isRecord(rawEntry)) {
          continue
        }
        const timestamp = normalizeTimestamp(rawEntry.updated_datetime ?? rawEntry.created_at)
        model = readOptionalString(rawEntry.display_model) ?? model
        const query = readOptionalString(rawEntry.query_str)
        if (query) {
          messages.push({
            role: 'user',
            text: query,
            ...(timestamp !== undefined ? { timestamp } : {})
          })
        }
        const answer = extractPerplexityAnswer(rawEntry)
        if (answer) {
          messages.push({
            role: 'assistant',
            text: answer,
            ...(timestamp !== undefined ? { timestamp } : {})
          })
        }
      }
    } else if (Array.isArray(thread.messages)) {
      for (const rawMsg of thread.messages) {
        if (!isRecord(rawMsg)) {
          continue
        }
        const role = normalizeRole(rawMsg.role ?? rawMsg.sender)
        const text = extractTextContent(rawMsg.content ?? rawMsg.text).trim()
        if (role && text) {
          const timestamp = normalizeTimestamp(rawMsg.timestamp ?? rawMsg.created_at)
          messages.push({ role, text, ...(timestamp !== undefined ? { timestamp } : {}) })
        }
      }
    }
    const chat = buildImportedChat({
      id: thread.uuid ?? thread.id,
      source: 'perplexity',
      title: thread.thread_title ?? thread.title ?? thread.query_str,
      model,
      createdAt: thread.created_at ?? thread.updated_datetime,
      updatedAt: thread.updated_datetime ?? thread.updated_at,
      messages,
      now,
      index: i
    })
    if (chat) {
      chats.push(chat)
    }
  }
  if (chats.length === 0 && threads.length > 0) {
    errors.push('No readable Perplexity threads found.')
  }
  return { chats, detectedSource: 'perplexity', errors, truncated }
}
