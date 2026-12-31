import { isChatGptPayload, parseChatGptJson } from './chatgpt'
import { isClaudePayload, parseClaudeJson } from './claude'
import {
  isGeminiTakeoutHtml,
  isGeminiTakeoutJson,
  parseGeminiTakeoutHtml,
  parseGeminiTakeoutJson
} from './gemini-takeout'
import { parseGenericChatJson } from './generic-chat-json'
import {
  isGrokPayload,
  isPerplexityPayload,
  parseGrokJson,
  parsePerplexityJson
} from './grok-perplexity'
import {
  isPerplexityMarkdown,
  looksLikeMarkdownTranscript,
  parseJsonlTranscript,
  parseMarkdownTranscript,
  parsePlainTextTranscript
} from './markdown-jsonl'
import { tryParseJson } from './normalize-chat'
import {
  IMPORTED_CHAT_LIMITS,
  isImportedChatSource,
  type ImportedChatSource,
  type ParseImportedChatsOptions,
  type ParseImportedChatsResult
} from './types'

function extensionOf(fileName: string | undefined): string {
  if (!fileName) {
    return ''
  }
  const dot = fileName.lastIndexOf('.')
  return dot === -1 ? '' : fileName.slice(dot).toLowerCase()
}

function parseForcedSource(
  text: string,
  source: ImportedChatSource,
  options: { fileName?: string; maxConversations: number; now: number }
): ParseImportedChatsResult {
  if (source === 'markdown') {
    return parseMarkdownTranscript(text, { source: 'markdown', ...options })
  }
  if (source === 'text') {
    return parsePlainTextTranscript(text, options)
  }
  if (source === 'jsonl') {
    return parseJsonlTranscript(text, options)
  }
  if (source === 'gemini') {
    const ext = extensionOf(options.fileName)
    if (isGeminiTakeoutHtml(text) || ext === '.html' || ext === '.htm') {
      return parseGeminiTakeoutHtml(text, options)
    }
  }
  if (source === 'perplexity') {
    const trimmed = text.trimStart()
    if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) {
      return parseMarkdownTranscript(text, { source: 'perplexity', ...options })
    }
  }
  const parsed = tryParseJson(text)
  if (!parsed.ok) {
    return {
      chats: [],
      detectedSource: source,
      errors: [`Invalid JSON for ${source} export.`],
      truncated: false
    }
  }
  switch (source) {
    case 'chatgpt':
      return parseChatGptJson(parsed.value, options)
    case 'claude':
      return parseClaudeJson(parsed.value, options)
    case 'gemini':
      return parseGeminiTakeoutJson(parsed.value, options)
    case 'grok':
      return parseGrokJson(parsed.value, options)
    case 'perplexity':
      return parsePerplexityJson(parsed.value, options)
    case 'librechat':
    case 'typingmind':
    case 'openrouter':
    case 'json':
      return parseGenericChatJson(parsed.value, { forcedSource: source, ...options })
  }
}

export function detectImportedChatSource(text: string, fileName?: string): ImportedChatSource {
  const cleaned = text.replace(/^\uFEFF/, '').trim()
  if (!cleaned) {
    return 'text'
  }
  const ext = extensionOf(fileName)
  if (ext === '.html' || ext === '.htm' || isGeminiTakeoutHtml(cleaned)) {
    return 'gemini'
  }
  if (ext === '.jsonl') {
    return 'jsonl'
  }
  if (cleaned.startsWith('{') || cleaned.startsWith('[')) {
    const parsed = tryParseJson(cleaned)
    if (parsed.ok) {
      if (isChatGptPayload(parsed.value)) {
        return 'chatgpt'
      }
      if (isClaudePayload(parsed.value)) {
        return 'claude'
      }
      if (isGeminiTakeoutJson(parsed.value)) {
        return 'gemini'
      }
      if (isGrokPayload(parsed.value)) {
        return 'grok'
      }
      if (isPerplexityPayload(parsed.value)) {
        return 'perplexity'
      }
      const generic = parseGenericChatJson(parsed.value, { maxConversations: 1 })
      return generic.detectedSource ?? 'json'
    }
    if (cleaned.startsWith('{')) {
      return 'jsonl'
    }
  }
  if (ext === '.md' || ext === '.markdown' || looksLikeMarkdownTranscript(cleaned)) {
    return isPerplexityMarkdown(cleaned) ? 'perplexity' : 'markdown'
  }
  return 'text'
}

export function parseImportedChats(
  rawText: string,
  options: ParseImportedChatsOptions = {}
): ParseImportedChatsResult {
  const cleaned = rawText.replace(/^\uFEFF/, '').trim()
  const maxConversations = options.maxConversations ?? IMPORTED_CHAT_LIMITS.maxConversations
  const now = options.now ?? Date.now()
  const shared = { fileName: options.fileName, maxConversations, now }

  if (!cleaned) {
    return { chats: [], detectedSource: null, errors: [], truncated: false }
  }
  if (options.source !== undefined && options.source !== 'auto') {
    if (!isImportedChatSource(options.source)) {
      return {
        chats: [],
        detectedSource: null,
        errors: [`Unsupported import source: ${String(options.source)}.`],
        truncated: false
      }
    }
    return parseForcedSource(cleaned, options.source, shared)
  }

  const ext = extensionOf(options.fileName)
  if (ext === '.html' || ext === '.htm' || isGeminiTakeoutHtml(cleaned)) {
    const htmlResult = parseGeminiTakeoutHtml(cleaned, shared)
    if (htmlResult.chats.length > 0 || ext === '.html' || ext === '.htm') {
      return htmlResult
    }
  }
  if (ext === '.jsonl') {
    return parseJsonlTranscript(cleaned, shared)
  }
  if (cleaned.startsWith('{') || cleaned.startsWith('[')) {
    const parsed = tryParseJson(cleaned)
    if (parsed.ok) {
      if (isChatGptPayload(parsed.value)) {
        return parseChatGptJson(parsed.value, shared)
      }
      if (isClaudePayload(parsed.value)) {
        return parseClaudeJson(parsed.value, shared)
      }
      if (isGeminiTakeoutJson(parsed.value)) {
        return parseGeminiTakeoutJson(parsed.value, shared)
      }
      if (isGrokPayload(parsed.value)) {
        return parseGrokJson(parsed.value, shared)
      }
      if (isPerplexityPayload(parsed.value)) {
        return parsePerplexityJson(parsed.value, shared)
      }
      return parseGenericChatJson(parsed.value, shared)
    }
    const jsonl = parseJsonlTranscript(cleaned, shared)
    if (jsonl.chats.length > 0) {
      return jsonl
    }
    if (ext === '.json') {
      return {
        chats: [],
        detectedSource: 'json',
        errors: ['File is not valid JSON.'],
        truncated: false
      }
    }
  }
  if (ext === '.md' || ext === '.markdown' || looksLikeMarkdownTranscript(cleaned)) {
    const source: ImportedChatSource = isPerplexityMarkdown(cleaned) ? 'perplexity' : 'markdown'
    return parseMarkdownTranscript(cleaned, { source, ...shared })
  }
  return parsePlainTextTranscript(cleaned, shared)
}
