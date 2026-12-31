import {
  buildImportedChat,
  extractTextContent,
  fileNameStem,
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

type GroupedBucket = {
  title?: string
  model?: string
  messages: ImportedChatMessage[]
}

function parseEmbeddedMessages(rawMessages: readonly unknown[]): ImportedChatMessage[] {
  const messages: ImportedChatMessage[] = []
  for (const rawMsg of rawMessages) {
    if (!isRecord(rawMsg)) {
      continue
    }
    const role = normalizeRole(rawMsg.role ?? rawMsg.sender ?? rawMsg.author)
    const content = extractTextContent(rawMsg.content ?? rawMsg.text ?? rawMsg.message).trim()
    if (role && content) {
      const timestamp = normalizeTimestamp(rawMsg.timestamp ?? rawMsg.created_at)
      messages.push({ role, text: content, ...(timestamp !== undefined ? { timestamp } : {}) })
    }
  }
  return messages
}

export function parseJsonlTranscript(
  text: string,
  options: { fileName?: string; maxConversations?: number; now?: number } = {}
): ParseImportedChatsResult {
  const maxConversations = options.maxConversations ?? IMPORTED_CHAT_LIMITS.maxConversations
  const now = options.now ?? Date.now()
  const lines = text.split(/\r?\n/)
  const chats: ImportedChat[] = []
  const grouped = new Map<string, GroupedBucket>()
  let invalidLines = 0
  let truncated = false

  for (const rawLine of lines) {
    const line = rawLine.trim()
    if (!line) {
      continue
    }
    const parsed = tryParseJson(line)
    if (!parsed.ok || !isRecord(parsed.value)) {
      invalidLines++
      continue
    }
    const row = parsed.value
    if (Array.isArray(row.messages)) {
      if (chats.length + grouped.size >= maxConversations) {
        truncated = true
        break
      }
      const chat = buildImportedChat({
        id: row.id ?? row.conversation_id,
        source: 'jsonl',
        title: row.title ?? row.name,
        model: row.model,
        createdAt: row.created_at ?? row.createdAt,
        updatedAt: row.updated_at ?? row.updatedAt,
        messages: parseEmbeddedMessages(row.messages),
        now,
        index: chats.length
      })
      if (chat) {
        chats.push(chat)
      }
      continue
    }
    const role = normalizeRole(row.role ?? row.sender ?? row.author)
    const content = extractTextContent(row.content ?? row.text ?? row.message).trim()
    if (!role || !content) {
      invalidLines++
      continue
    }
    const groupKey = readOptionalString(row.conversation_id ?? row.chat_id ?? row.session_id) ?? ''
    let bucket = grouped.get(groupKey)
    if (!bucket) {
      if (chats.length + grouped.size >= maxConversations) {
        truncated = true
        break
      }
      bucket = {
        title: readOptionalString(row.title),
        model: readOptionalString(row.model),
        messages: []
      }
      grouped.set(groupKey, bucket)
    }
    const timestamp = normalizeTimestamp(row.timestamp ?? row.created_at ?? row.createdAt)
    bucket.messages.push({ role, text: content, ...(timestamp !== undefined ? { timestamp } : {}) })
  }

  for (const [key, bucket] of grouped) {
    if (chats.length >= maxConversations) {
      truncated = true
      break
    }
    const chat = buildImportedChat({
      id: key || undefined,
      source: 'jsonl',
      title: bucket.title ?? (key === '' ? fileNameStem(options.fileName) : undefined),
      model: bucket.model,
      messages: bucket.messages,
      now,
      index: chats.length
    })
    if (chat) {
      chats.push(chat)
    }
  }

  const errors: string[] = []
  if (chats.length === 0) {
    errors.push('No readable JSONL messages found.')
  } else if (invalidLines > 0) {
    errors.push(`Skipped ${invalidLines} unrecognized JSONL line(s).`)
  }
  return { chats, detectedSource: 'jsonl', errors, truncated }
}
