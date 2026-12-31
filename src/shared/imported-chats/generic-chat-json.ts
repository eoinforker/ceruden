import {
  buildImportedChat,
  extractTextContent,
  fileNameStem,
  isRecord,
  normalizeRole,
  normalizeTimestamp,
  readOptionalString
} from './normalize-chat'
import {
  IMPORTED_CHAT_LIMITS,
  type ImportedChat,
  type ImportedChatMessage,
  type ImportedChatRole,
  type ImportedChatSource,
  type ParseImportedChatsResult
} from './types'

type GenericJsonSource = 'librechat' | 'typingmind' | 'openrouter' | 'json'

function inferRoleFromRecord(record: Record<string, unknown>): ImportedChatRole | null {
  if (typeof record.isCreatedByUser === 'boolean') {
    return record.isCreatedByUser ? 'user' : 'assistant'
  }
  if (record.is_user === true) {
    return 'user'
  }
  return (
    normalizeRole(record.role) ??
    normalizeRole(record.sender) ??
    normalizeRole(record.author) ??
    normalizeRole(record.type)
  )
}

function isMessageLike(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) {
    return false
  }
  const hasRole =
    typeof value.role === 'string' ||
    typeof value.sender === 'string' ||
    typeof value.author === 'string' ||
    typeof value.isCreatedByUser === 'boolean'
  const hasBody = 'content' in value || 'text' in value || 'message' in value || 'parts' in value
  return hasRole && hasBody
}

function detectSourceFromConversation(
  item: Record<string, unknown>,
  root: unknown
): GenericJsonSource {
  if (
    typeof item.conversationId === 'string' ||
    typeof item.endpoint === 'string' ||
    (isRecord(root) && typeof root.conversationId === 'string') ||
    (isRecord(root) && typeof root.endpoint === 'string') ||
    (isRecord(root) && root.recursive !== undefined && isRecord(root.conversation))
  ) {
    return 'librechat'
  }
  if (
    typeof item.chatTitle === 'string' ||
    typeof item.chatID === 'string' ||
    (isRecord(root) && isRecord(root.data) && Array.isArray(root.data.chats)) ||
    (isRecord(root) && Array.isArray(root.chats))
  ) {
    return 'typingmind'
  }
  const model = readOptionalString(item.model)
  if (
    (isRecord(root) && isRecord(root.characters) && isRecord(root.messages)) ||
    (isRecord(item) && isRecord(item.characters)) ||
    (typeof model === 'string' && /^[a-z0-9_-]+\/[a-z0-9._-]+/i.test(model))
  ) {
    return 'openrouter'
  }
  if (
    Array.isArray(item.messages) &&
    item.messages.some((m) => isRecord(m) && 'isCreatedByUser' in m)
  ) {
    return 'librechat'
  }
  return 'json'
}

function flattenLibreChatMessages(rawMessages: readonly unknown[]): ImportedChatMessage[] {
  const result: ImportedChatMessage[] = []
  const visited = new Set<object>()
  const stack: unknown[] = rawMessages.toReversed()
  while (stack.length > 0 && result.length < IMPORTED_CHAT_LIMITS.maxMessagesPerChat) {
    const current = stack.pop()
    if (!isRecord(current) || visited.has(current)) {
      continue
    }
    visited.add(current)
    const role = inferRoleFromRecord(current)
    const text = extractTextContent(current.text ?? current.content ?? current.message).trim()
    if (role && text) {
      const timestamp = normalizeTimestamp(
        current.createdAt ?? current.created_at ?? current.timestamp ?? current.updatedAt
      )
      result.push({ role, text, ...(timestamp !== undefined ? { timestamp } : {}) })
    }
    if (Array.isArray(current.children) && current.children.length > 0) {
      // Follow the latest edited branch (last child) to avoid duplicating alternate retries.
      stack.push(current.children.at(-1))
    }
  }
  return result
}

function extractOpenRouterMapMessages(
  messagesMap: Record<string, unknown>,
  characters: Record<string, unknown>
): ImportedChatMessage[] {
  const entries = Object.values(messagesMap).filter(isRecord)
  entries.sort((a, b) => {
    const ta = normalizeTimestamp(a.createdAt ?? a.updatedAt ?? a.timestamp) ?? 0
    const tb = normalizeTimestamp(b.createdAt ?? b.updatedAt ?? b.timestamp) ?? 0
    return ta - tb
  })
  const result: ImportedChatMessage[] = []
  for (const entry of entries) {
    const charId = typeof entry.characterId === 'string' ? entry.characterId : undefined
    const rawChar = charId && Object.hasOwn(characters, charId) ? characters[charId] : undefined
    const charObj = isRecord(rawChar) ? rawChar : null
    const role =
      inferRoleFromRecord(entry) ??
      (charObj && charObj.type === 'user'
        ? 'user'
        : charObj
          ? 'assistant'
          : typeof entry.type === 'string' && entry.type === 'user'
            ? 'user'
            : null)
    const text = extractTextContent(entry.content ?? entry.text ?? entry.message).trim()
    if (!role || !text) {
      continue
    }
    const timestamp = normalizeTimestamp(entry.createdAt ?? entry.updatedAt ?? entry.timestamp)
    result.push({ role, text, ...(timestamp !== undefined ? { timestamp } : {}) })
  }
  return result
}

function extractConversationList(data: unknown): Record<string, unknown>[] {
  if (Array.isArray(data)) {
    if (data.length > 0 && data.every((item) => !isRecord(item) || isMessageLike(item))) {
      return data.some(isMessageLike) ? [{ messages: data }] : []
    }
    return data.filter(isRecord)
  }
  if (!isRecord(data)) {
    return []
  }
  if (isRecord(data.data) && Array.isArray(data.data.chats)) {
    return data.data.chats.filter(isRecord)
  }
  if (Array.isArray(data.chats)) {
    return data.chats.filter(isRecord)
  }
  if (Array.isArray(data.conversations)) {
    return data.conversations.filter(isRecord)
  }
  if (isRecord(data.conversation) && Array.isArray(data.messages)) {
    return [{ ...data.conversation, messages: data.messages }]
  }
  if (isRecord(data.data) && Array.isArray(data.data.messages)) {
    return [data.data]
  }
  if (Array.isArray(data.messages) || isRecord(data.messages)) {
    return [data]
  }
  if (Array.isArray(data.history)) {
    return [{ ...data, messages: data.history }]
  }
  return []
}

function extractMessagesFromRecord(item: Record<string, unknown>): ImportedChatMessage[] {
  if (isRecord(item.messages)) {
    const characters = isRecord(item.characters) ? item.characters : {}
    return extractOpenRouterMapMessages(item.messages, characters)
  }
  if (!Array.isArray(item.messages)) {
    return []
  }
  const hasChildren = item.messages.some((m) => isRecord(m) && Array.isArray(m.children))
  if (hasChildren) {
    return flattenLibreChatMessages(item.messages)
  }
  const result: ImportedChatMessage[] = []
  for (const rawMsg of item.messages) {
    if (!isRecord(rawMsg)) {
      continue
    }
    const role = inferRoleFromRecord(rawMsg)
    const text = extractTextContent(
      rawMsg.content ?? rawMsg.text ?? rawMsg.message ?? rawMsg.parts
    ).trim()
    if (!role || !text) {
      continue
    }
    const timestamp = normalizeTimestamp(
      rawMsg.createdAt ?? rawMsg.created_at ?? rawMsg.timestamp ?? rawMsg.date
    )
    result.push({ role, text, ...(timestamp !== undefined ? { timestamp } : {}) })
  }
  return result
}

export function parseGenericChatJson(
  data: unknown,
  options: {
    forcedSource?: ImportedChatSource
    fileName?: string
    maxConversations?: number
    now?: number
  } = {}
): ParseImportedChatsResult {
  const maxConversations = options.maxConversations ?? IMPORTED_CHAT_LIMITS.maxConversations
  const now = options.now ?? Date.now()
  const items = extractConversationList(data)
  const chats: ImportedChat[] = []
  const errors: string[] = []
  let detectedSource: ImportedChatSource | null = options.forcedSource ?? null
  let truncated = false
  const fallbackStem = items.length === 1 ? fileNameStem(options.fileName) : undefined

  for (let i = 0; i < items.length; i++) {
    const item = items[i]
    if (chats.length >= maxConversations) {
      truncated = true
      break
    }
    const messages = extractMessagesFromRecord(item)
    if (messages.length === 0) {
      continue
    }
    const source = options.forcedSource ?? detectSourceFromConversation(item, data)
    if (detectedSource === null) {
      detectedSource = source
    }
    const model =
      readOptionalString(item.model) ??
      readOptionalString(item.modelId) ??
      readOptionalString(isRecord(item.chatParams) ? item.chatParams.model : undefined)
    const chat = buildImportedChat({
      id: item.conversationId ?? item.chatID ?? item.id ?? item.uuid,
      source,
      title: item.chatTitle ?? item.title ?? item.name ?? fallbackStem,
      model,
      createdAt: item.createdAt ?? item.created_at ?? item.create_time ?? item.timestamp,
      updatedAt: item.updatedAt ?? item.updated_at ?? item.update_time,
      messages,
      now,
      index: i
    })
    if (chat) {
      chats.push(chat)
    }
  }

  if (chats.length === 0) {
    errors.push('Unsupported JSON chat format.')
  }
  return { chats, detectedSource, errors, truncated }
}
