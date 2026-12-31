import {
  buildImportedChat,
  extractTextContent,
  isRecord,
  normalizeRole,
  normalizeTimestamp
} from './normalize-chat'
import {
  IMPORTED_CHAT_LIMITS,
  type ImportedChat,
  type ImportedChatMessage,
  type ParseImportedChatsResult
} from './types'

function isClaudeConversation(value: unknown): value is Record<string, unknown> {
  return isRecord(value) && Array.isArray(value.chat_messages)
}

export function isClaudePayload(data: unknown): boolean {
  if (Array.isArray(data)) {
    return data.some(isClaudeConversation)
  }
  return isClaudeConversation(data)
}

function extractClaudeMessageText(entry: Record<string, unknown>): string {
  if (Array.isArray(entry.content)) {
    const fromBlocks = extractTextContent(entry.content).trim()
    if (fromBlocks) {
      return fromBlocks
    }
  }
  if (typeof entry.text === 'string') {
    return entry.text.trim()
  }
  return extractTextContent(entry.content).trim()
}

export function parseClaudeJson(
  data: unknown,
  options: { maxConversations?: number; now?: number } = {}
): ParseImportedChatsResult {
  const maxConversations = options.maxConversations ?? IMPORTED_CHAT_LIMITS.maxConversations
  const now = options.now ?? Date.now()
  const items = Array.isArray(data) ? data : isRecord(data) ? [data] : []
  const chats: ImportedChat[] = []
  const errors: string[] = []
  let truncated = false

  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (!isClaudeConversation(item) || !Array.isArray(item.chat_messages)) {
      continue
    }
    if (chats.length >= maxConversations) {
      truncated = true
      break
    }
    const messages: ImportedChatMessage[] = []
    for (const rawMsg of item.chat_messages) {
      if (!isRecord(rawMsg)) {
        continue
      }
      const role = normalizeRole(rawMsg.sender ?? rawMsg.role)
      if (!role) {
        continue
      }
      const text = extractClaudeMessageText(rawMsg)
      if (!text) {
        continue
      }
      const timestamp = normalizeTimestamp(rawMsg.created_at ?? rawMsg.updated_at)
      messages.push({ role, text, ...(timestamp !== undefined ? { timestamp } : {}) })
    }
    const chat = buildImportedChat({
      id: item.uuid ?? item.id,
      source: 'claude',
      title: item.name ?? item.title,
      model: item.model,
      createdAt: item.created_at,
      updatedAt: item.updated_at,
      messages,
      now,
      index: i
    })
    if (chat) {
      chats.push(chat)
    }
  }
  if (chats.length === 0 && items.length > 0) {
    errors.push('No readable Claude conversations found.')
  }
  return { chats, detectedSource: 'claude', errors, truncated }
}
