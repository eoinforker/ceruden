export { parseJsonlTranscript } from './jsonl'
import { buildImportedChat, fileNameStem, normalizeRole } from './normalize-chat'
import type {
  ImportedChatMessage,
  ImportedChatRole,
  ImportedChatSource,
  ParseImportedChatsResult
} from './types'

const ROLE_HEADING_RE =
  /^#{1,6}\s+(User|You|Human|Prompt|Question|Query|Me|Assistant|AI|Model|ChatGPT|Claude|Gemini|Bard|Grok|Perplexity|Bot|Answer|Response|System|Developer)(?:[ \t]*:)?$/i

const ROLE_BOLD_RE =
  /^\*\*(User|You|Human|Prompt|Question|Query|Me|Assistant|AI|Model|ChatGPT|Claude|Gemini|Bard|Grok|Perplexity|Bot|Answer|Response|System|Developer)\s*:?\*\*\s*:?\s*(.*)$/i

const ROLE_PLAIN_RE =
  /^(User|You|Human|Prompt|Question|Assistant|AI|Model|ChatGPT|Claude|Gemini|Bard|Grok|Perplexity|System)\s*:\s*(.*)$/i

const FENCE_RE = /^\s*(`{3,}|~{3,})/

type Frontmatter = {
  title?: string
  model?: string
  createdAt?: string
  sourceHint?: string
}

function parseFrontmatter(lines: readonly string[]): { meta: Frontmatter; bodyStart: number } {
  if (lines[0]?.trim() !== '---') {
    return { meta: {}, bodyStart: 0 }
  }
  const meta: Frontmatter = {}
  const maxLines = Math.min(lines.length, 40)
  for (let i = 1; i < maxLines; i++) {
    const trimmed = lines[i].trim()
    if (trimmed === '---' || trimmed === '...') {
      return { meta, bodyStart: i + 1 }
    }
    const colon = trimmed.indexOf(':')
    if (colon <= 0) {
      continue
    }
    const key = trimmed.slice(0, colon).trim().toLowerCase()
    const rawVal = trimmed
      .slice(colon + 1)
      .trim()
      .replace(/^["']|["']$/g, '')
    if (!rawVal) {
      continue
    }
    if (key === 'title') {
      meta.title = rawVal
    } else if (key === 'model') {
      meta.model = rawVal
    } else if (key === 'date' || key === 'created' || key === 'created_at') {
      meta.createdAt = rawVal
    } else if (key === 'source' || key === 'url') {
      meta.sourceHint = rawVal
    }
  }
  return { meta: {}, bodyStart: 0 }
}

function updateFenceState(
  line: string,
  active: { char: string; len: number } | null
): { char: string; len: number } | null {
  const match = FENCE_RE.exec(line)
  if (!match) {
    return active
  }
  const marker = match[1]
  const char = marker[0]
  if (!active) {
    const info = line.slice(match[0].length)
    if (char === '`' && info.includes('`')) {
      return null
    }
    return { char, len: marker.length }
  }
  if (active.char === char && marker.length >= active.len && line.trim().length === marker.length) {
    return null
  }
  return active
}

export function looksLikeMarkdownTranscript(text: string): boolean {
  const lines = text.slice(0, 65_536).split(/\r?\n/)
  let fence: { char: string; len: number } | null = null
  let hits = 0
  for (const line of lines) {
    fence = updateFenceState(line, fence)
    if (fence) {
      continue
    }
    if (ROLE_HEADING_RE.test(line.trimEnd()) || ROLE_BOLD_RE.test(line)) {
      hits++
      if (hits >= 1) {
        return true
      }
    }
  }
  return false
}

export function isPerplexityMarkdown(text: string): boolean {
  const head = text.slice(0, 4096).toLowerCase()
  return head.includes('perplexity.ai') || /^source:\s*perplexity\b/m.test(head)
}

export function parseMarkdownTranscript(
  text: string,
  options: { source?: ImportedChatSource; fileName?: string; now?: number } = {}
): ParseImportedChatsResult {
  const now = options.now ?? Date.now()
  const lines = text.replace(/\r\n/g, '\n').split('\n')
  const { meta, bodyStart } = parseFrontmatter(lines)
  const source = options.source ?? (isPerplexityMarkdown(text) ? 'perplexity' : 'markdown')
  let title = meta.title
  const messages: ImportedChatMessage[] = []
  let currentRole: ImportedChatRole | null = null
  let buffer: string[] = []
  let fence: { char: string; len: number } | null = null

  const flush = (): void => {
    if (!currentRole) {
      buffer = []
      return
    }
    const body = buffer.join('\n').trim()
    if (body) {
      messages.push({ role: currentRole, text: body })
    }
    buffer = []
  }

  for (let i = bodyStart; i < lines.length; i++) {
    const line = lines[i]
    const nextFence = updateFenceState(line, fence)
    const inCode = fence !== null || nextFence !== null
    fence = nextFence

    if (!inCode) {
      const heading = ROLE_HEADING_RE.exec(line.trimEnd())
      if (heading) {
        const role = normalizeRole(heading[1])
        if (role) {
          flush()
          currentRole = role
          continue
        }
      }
      const bold = ROLE_BOLD_RE.exec(line)
      if (bold) {
        const role = normalizeRole(bold[1])
        if (role) {
          flush()
          currentRole = role
          if (bold[2].trim()) {
            buffer.push(bold[2])
          }
          continue
        }
      }
      if (currentRole === null && !title) {
        const h1 = /^#\s+(.+)$/.exec(line.trim())
        if (h1) {
          title = h1[1].trim()
          continue
        }
      }
    }
    if (currentRole !== null) {
      buffer.push(line)
    }
  }
  flush()

  if (messages.length === 0) {
    const trimmed = lines.slice(bodyStart).join('\n').trim()
    if (trimmed) {
      messages.push({ role: 'user', text: trimmed })
    }
  }

  const chat = buildImportedChat({
    source,
    title: title ?? fileNameStem(options.fileName),
    model: meta.model,
    createdAt: meta.createdAt,
    messages,
    now,
    index: 0
  })
  return {
    chats: chat ? [chat] : [],
    detectedSource: source,
    errors: chat ? [] : ['No readable Markdown chat content found.'],
    truncated: false
  }
}

export function parsePlainTextTranscript(
  text: string,
  options: { fileName?: string; now?: number } = {}
): ParseImportedChatsResult {
  const now = options.now ?? Date.now()
  const normalized = text.replace(/\r\n/g, '\n').trim()
  if (!normalized) {
    return { chats: [], detectedSource: 'text', errors: [], truncated: false }
  }
  const lines = normalized.split('\n')
  const turns: ImportedChatMessage[] = []
  let currentRole: ImportedChatRole | null = null
  let buffer: string[] = []
  let fence: { char: string; len: number } | null = null

  const flush = (): void => {
    if (!currentRole) {
      buffer = []
      return
    }
    const body = buffer.join('\n').trim()
    if (body) {
      turns.push({ role: currentRole, text: body })
    }
    buffer = []
  }

  for (const line of lines) {
    const nextFence = updateFenceState(line, fence)
    const inCode = fence !== null || nextFence !== null
    fence = nextFence
    if (!inCode) {
      const match = ROLE_PLAIN_RE.exec(line)
      if (match) {
        const role = normalizeRole(match[1])
        if (role) {
          flush()
          currentRole = role
          if (match[2].trim()) {
            buffer.push(match[2])
          }
          continue
        }
      }
    }
    if (currentRole !== null) {
      buffer.push(line)
    }
  }
  flush()

  const hasAssistant = turns.some((turn) => turn.role === 'assistant')
  const messages: ImportedChatMessage[] =
    turns.length >= 2 && hasAssistant ? turns : [{ role: 'user', text: normalized }]
  const chat = buildImportedChat({
    source: 'text',
    title: fileNameStem(options.fileName),
    messages,
    now,
    index: 0
  })
  return {
    chats: chat ? [chat] : [],
    detectedSource: 'text',
    errors: [],
    truncated: false
  }
}
