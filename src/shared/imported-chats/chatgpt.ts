import {
  buildImportedChat,
  extractTextContent,
  isRecord,
  normalizeRole,
  normalizeTimestamp,
  readOptionalString
} from './normalize-chat'
import {
  IMPORTED_CHAT_LIMITS,
  type ImportedChat,
  type ImportedChatMessage,
  type ParseImportedChatsResult
} from './types'

function isChatGptConversation(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value) || !isRecord(value.mapping)) {
    return false
  }
  const entries = Object.values(value.mapping)
  if (entries.length === 0) {
    return typeof value.current_node === 'string' || typeof value.conversation_id === 'string'
  }
  return entries
    .slice(0, 64)
    .some(
      (sample) =>
        isRecord(sample) &&
        ('message' in sample || 'parent' in sample || Array.isArray(sample.children))
    )
}

export function isChatGptPayload(data: unknown): boolean {
  if (Array.isArray(data)) {
    return data.some(isChatGptConversation)
  }
  return isChatGptConversation(data)
}

function findFallbackLeafId(mapping: Record<string, unknown>): string | null {
  const keys = Object.keys(mapping)
  if (keys.length === 0) {
    return null
  }
  let bestId: string | null = null
  let bestTime = -1
  let bestIsLeaf = false
  for (const key of keys) {
    const node = mapping[key]
    if (!isRecord(node)) {
      continue
    }
    const children = Array.isArray(node.children) ? node.children : []
    const isLeaf = children.length === 0
    const message = isRecord(node.message) ? node.message : null
    const ts = message ? (normalizeTimestamp(message.create_time) ?? 0) : 0
    if (bestId === null || (isLeaf && !bestIsLeaf) || (isLeaf === bestIsLeaf && ts >= bestTime)) {
      bestId = key
      bestTime = ts
      bestIsLeaf = isLeaf
    }
  }
  return bestId
}

function extractChatGptMessages(
  mapping: Record<string, unknown>,
  currentNode: unknown
): { messages: ImportedChatMessage[]; model?: string } {
  let cursor =
    typeof currentNode === 'string' && Object.hasOwn(mapping, currentNode)
      ? currentNode
      : findFallbackLeafId(mapping)
  const visited = new Set<string>()
  const chain: Record<string, unknown>[] = []
  const maxSteps = Math.min(
    Object.keys(mapping).length,
    IMPORTED_CHAT_LIMITS.maxMessagesPerChat * 2
  )
  while (cursor && !visited.has(cursor) && visited.size <= maxSteps) {
    visited.add(cursor)
    const node = Object.hasOwn(mapping, cursor) ? mapping[cursor] : undefined
    if (!isRecord(node)) {
      break
    }
    chain.push(node)
    cursor = typeof node.parent === 'string' ? node.parent : null
  }
  chain.reverse()

  const messages: ImportedChatMessage[] = []
  let model: string | undefined
  for (const node of chain) {
    if (!isRecord(node.message)) {
      continue
    }
    const message = node.message
    const metadata = isRecord(message.metadata) ? message.metadata : null
    if (metadata?.is_visually_hidden_from_conversation === true) {
      continue
    }
    const author = isRecord(message.author) ? message.author : null
    const role = normalizeRole(author?.role)
    if (!role) {
      continue
    }
    const text = extractTextContent(message.content).trim()
    if (!text) {
      continue
    }
    const slug = readOptionalString(metadata?.model_slug)
    if (slug && role === 'assistant') {
      model = slug
    }
    const timestamp = normalizeTimestamp(message.create_time)
    messages.push({ role, text, ...(timestamp !== undefined ? { timestamp } : {}) })
  }
  return { messages, model }
}

export function parseChatGptJson(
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
    if (!isChatGptConversation(item)) {
      continue
    }
    if (chats.length >= maxConversations) {
      truncated = true
      break
    }
    const mapping = isRecord(item.mapping) ? item.mapping : {}
    const { messages, model } = extractChatGptMessages(mapping, item.current_node)
    const chat = buildImportedChat({
      id: item.conversation_id ?? item.id,
      source: 'chatgpt',
      title: item.title,
      model: model ?? item.default_model_slug,
      createdAt: item.create_time,
      updatedAt: item.update_time,
      messages,
      now,
      index: i
    })
    if (chat) {
      chats.push(chat)
    }
  }
  if (chats.length === 0 && items.length > 0) {
    errors.push('No readable ChatGPT conversations found.')
  }
  return { chats, detectedSource: 'chatgpt', errors, truncated }
}
