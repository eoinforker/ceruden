export const IMPORTED_CHAT_SOURCE_IDS = [
  'chatgpt',
  'claude',
  'gemini',
  'grok',
  'perplexity',
  'librechat',
  'typingmind',
  'openrouter',
  'json',
  'jsonl',
  'markdown',
  'text'
] as const

export type ImportedChatSource = (typeof IMPORTED_CHAT_SOURCE_IDS)[number]

export const IMPORTED_CHAT_SOURCE_OPTIONS = ['auto', ...IMPORTED_CHAT_SOURCE_IDS] as const

export type ImportedChatSourceOption = (typeof IMPORTED_CHAT_SOURCE_OPTIONS)[number]

export const IMPORTED_CHAT_SOURCE_LABELS: Readonly<Record<ImportedChatSource, string>> = {
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  gemini: 'Gemini',
  grok: 'Grok',
  perplexity: 'Perplexity',
  librechat: 'LibreChat',
  typingmind: 'TypingMind',
  openrouter: 'OpenRouter',
  json: 'JSON',
  jsonl: 'JSONL',
  markdown: 'Markdown',
  text: 'Plain Text'
}

export function getImportedChatSourceLabel(source: ImportedChatSource): string {
  return IMPORTED_CHAT_SOURCE_LABELS[source]
}

export function isImportedChatSourceOption(value: unknown): value is ImportedChatSourceOption {
  return (
    typeof value === 'string' && IMPORTED_CHAT_SOURCE_OPTIONS.some((option) => option === value)
  )
}

export function isImportedChatSource(value: unknown): value is ImportedChatSource {
  return typeof value === 'string' && IMPORTED_CHAT_SOURCE_IDS.some((source) => source === value)
}

export type ImportedChatRole = 'user' | 'assistant' | 'system'

export type ImportedChatMessage = {
  role: ImportedChatRole
  text: string
  timestamp?: number
}

/**
 * Canonical conversation parsed from an external LLM export or pasted text.
 *
 * `contentHash` note: pure-TS parsers populate a deterministic non-cryptographic
 * 64-bit FNV-1a fingerprint (`fnv1a64:<hex>`) so shared code stays free of Node
 * built-ins. The main-process store recomputes `contentHash` as a lowercase hex
 * SHA-256 digest over `canonicalHashPayload` before deduplicating or saving.
 */
export type ImportedChat = {
  id: string
  source: ImportedChatSource
  sourceLabel: string
  title: string
  model?: string
  createdAt: number
  updatedAt: number
  messages: ImportedChatMessage[]
  contentHash: string
}

export type ImportedChatSummary = {
  id: string
  source: ImportedChatSource
  sourceLabel: string
  title: string
  model?: string
  createdAt: number
  updatedAt: number
  importedAt: number
  messageCount: number
  turnCount: number
  preview: string
  lastPrompt: string | null
  lastAssistantMessage: string | null
  /** Lowercase SHA-256 hex digest computed by the main-process store for deduplication. */
  contentHash: string
  transcriptPath: string
}

export type ImportedChatDetail = {
  summary: ImportedChatSummary
  markdown: string
  capturedText: string
}

export type ImportChatsResult = {
  canceled?: boolean
  imported: ImportedChatSummary[]
  importedCount: number
  duplicateCount: number
  skippedCount: number
  truncatedCount: number
  errors: string[]
}

export type PickAndImportChatsArgs = {
  source?: ImportedChatSourceOption
}

export type ImportChatsFromTextArgs = {
  text: string
  source?: ImportedChatSourceOption
  fileName?: string
}

export type ListImportedChatsArgs = {
  query?: string
}

export type ReadImportedChatArgs = {
  id: string
}

export type DeleteImportedChatArgs = {
  id: string
}

export type DeleteImportedChatResult = {
  deleted: boolean
}

export type ImportedChatsAiVaultApi = {
  pickAndImportChats?: (args?: PickAndImportChatsArgs) => Promise<ImportChatsResult>
  importChatsFromText?: (args: ImportChatsFromTextArgs) => Promise<ImportChatsResult>
  listImportedChats?: (args?: ListImportedChatsArgs) => Promise<ImportedChatSummary[]>
  readImportedChat?: (args: ReadImportedChatArgs) => Promise<ImportedChatDetail | null>
  deleteImportedChat?: (args: DeleteImportedChatArgs) => Promise<DeleteImportedChatResult>
}

export type ParseImportedChatsOptions = {
  fileName?: string
  source?: ImportedChatSourceOption
  maxConversations?: number
  now?: number
}

export type ParseImportedChatsResult = {
  chats: ImportedChat[]
  detectedSource: ImportedChatSource | null
  errors: string[]
  truncated: boolean
}

export const IMPORTED_CHAT_LIMITS = {
  maxArchiveBytes: 250 * 1024 * 1024,
  maxMemberBytes: 100 * 1024 * 1024,
  maxArchiveUncompressedBytes: 200 * 1024 * 1024,
  maxArchiveQueuedBytes: 100 * 1024 * 1024,
  maxArchiveEntries: 500,
  maxArchiveRawEntries: 50_000,
  maxConversations: 5000,
  maxChatBytes: 4 * 1024 * 1024,
  maxPasteBytes: 10 * 1024 * 1024,
  maxMessagesPerChat: 20_000,
  maxCapturedChars: 32_000,
  maxPreviewChars: 240,
  maxTitleChars: 140,
  maxQueryChars: 512,
  maxReportedErrors: 50
} as const
