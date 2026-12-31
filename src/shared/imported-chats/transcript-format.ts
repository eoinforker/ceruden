import { clipInline, isValidTimestampMs } from './normalize-chat'
import {
  IMPORTED_CHAT_LIMITS,
  type ImportedChat,
  type ImportedChatMessage,
  type ImportedChatRole,
  type ImportedChatSummary
} from './types'

const ROLE_HEADINGS: Readonly<Record<ImportedChatRole, string>> = {
  user: 'User',
  assistant: 'Assistant',
  system: 'System'
}

function sanitizeHeadingText(value: string): string {
  let out = ''
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i)
    out += code < 0x20 || code === 0x7f ? ' ' : value[i]
  }
  return out.replace(/\s+/g, ' ').trim() || 'Imported chat'
}

export function formatIsoTimestamp(timestamp: number): string {
  return isValidTimestampMs(timestamp) ? new Date(timestamp).toISOString() : ''
}

function formatIso(timestamp: number): string {
  return formatIsoTimestamp(timestamp)
}

export function formatImportedChatMarkdown(chat: ImportedChat): string {
  const lines: string[] = [`# ${sanitizeHeadingText(chat.title)}`, '']
  const meta: string[] = [`Source: ${chat.sourceLabel}`]
  if (chat.model) {
    meta.push(`Model: ${sanitizeHeadingText(chat.model)}`)
  }
  const createdIso = formatIso(chat.createdAt)
  if (createdIso) {
    meta.push(`Created: ${createdIso}`)
  }
  const updatedIso = formatIso(chat.updatedAt)
  if (updatedIso && updatedIso !== createdIso) {
    meta.push(`Updated: ${updatedIso}`)
  }
  meta.push(`Messages: ${chat.messages.length}`)
  for (const entry of meta) {
    lines.push(`- ${entry}`)
  }
  lines.push('', '---')

  for (const message of chat.messages) {
    const label = ROLE_HEADINGS[message.role]
    const stamp = message.timestamp !== undefined ? formatIso(message.timestamp) : ''
    lines.push('', stamp ? `## ${label} (${stamp})` : `## ${label}`, '', message.text.trim())
  }
  lines.push('')
  return lines.join('\n')
}

export function buildImportedChatCapturedText(
  messages: readonly ImportedChatMessage[],
  maxChars: number = IMPORTED_CHAT_LIMITS.maxCapturedChars
): string {
  if (messages.length === 0 || maxChars <= 0) {
    return ''
  }
  const formatted = messages
    .map((message) => `${message.role}: ${message.text.trim()}`)
    .filter((entry) => entry.length > 0)
  const full = formatted.join('\n\n')
  if (full.length <= maxChars) {
    return full
  }
  const prefix = '[earlier messages omitted]\n\n'
  const budget = Math.max(200, maxChars - prefix.length)
  return `${prefix}${full.slice(full.length - budget).trimStart()}`
}

export function clipMarkdownForCapturedText(
  markdown: string,
  maxChars: number = IMPORTED_CHAT_LIMITS.maxCapturedChars
): string {
  const divider = '\n---\n'
  const idx = markdown.indexOf(divider)
  const body = (idx === -1 ? markdown : markdown.slice(idx + divider.length)).trim()
  if (body.length <= maxChars) {
    return body
  }
  const prefix = '[earlier messages omitted]\n\n'
  const budget = Math.max(200, maxChars - prefix.length)
  return `${prefix}${body.slice(body.length - budget).trimStart()}`
}

export function extractImportedChatHints(messages: readonly ImportedChatMessage[]): {
  preview: string
  lastPrompt: string | null
  lastAssistantMessage: string | null
  turnCount: number
} {
  const userMessages = messages.filter((message) => message.role === 'user')
  const assistantMessages = messages.filter((message) => message.role === 'assistant')
  const firstPreviewSource = userMessages[0] ?? messages[0]
  const lastUser = userMessages.at(-1)
  const lastAssistant = assistantMessages.at(-1)
  return {
    preview: firstPreviewSource
      ? clipInline(firstPreviewSource.text, IMPORTED_CHAT_LIMITS.maxPreviewChars)
      : '',
    lastPrompt: lastUser ? clipInline(lastUser.text, IMPORTED_CHAT_LIMITS.maxPreviewChars) : null,
    lastAssistantMessage: lastAssistant
      ? clipInline(lastAssistant.text, IMPORTED_CHAT_LIMITS.maxPreviewChars)
      : null,
    turnCount: userMessages.length > 0 ? userMessages.length : Math.ceil(messages.length / 2)
  }
}

export function buildImportedChatSummary(
  chat: ImportedChat,
  options: { id: string; contentHash: string; transcriptPath: string; importedAt: number }
): ImportedChatSummary {
  const hints = extractImportedChatHints(chat.messages)
  return {
    id: options.id,
    source: chat.source,
    sourceLabel: chat.sourceLabel,
    title: chat.title,
    ...(chat.model ? { model: chat.model } : {}),
    createdAt: chat.createdAt,
    updatedAt: chat.updatedAt,
    importedAt: options.importedAt,
    messageCount: chat.messages.length,
    turnCount: hints.turnCount,
    preview: hints.preview,
    lastPrompt: hints.lastPrompt,
    lastAssistantMessage: hints.lastAssistantMessage,
    contentHash: options.contentHash,
    transcriptPath: options.transcriptPath
  }
}
