import { translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { NativeChatCitation, NativeChatCitationKind } from './native-chat-cite-types'

const MAX_EXCERPT_CHARS = 240

function sanitizeSingleLine(value: string): string {
  return value.replaceAll(/\s+/g, ' ').trim()
}

function truncateExcerpt(value: string): string {
  const clean = sanitizeSingleLine(value)
  if (clean.length <= MAX_EXCERPT_CHARS) {
    return clean
  }
  return `${clean.slice(0, MAX_EXCERPT_CHARS - 1).trimEnd()}…`
}

/** Human-readable localized kind prefix for Cite chips (e.g. "Artifact", "Task", "Option"). */
export function nativeChatCitationKindLabel(
  kind: NativeChatCitationKind,
  t: Translate = translate
): string {
  if (kind === 'artifact') {
    return t('components.native-chat.cite.kindArtifact', 'Artifact')
  }
  if (kind === 'task') {
    return t('components.native-chat.cite.kindTask', 'Task')
  }
  return t('components.native-chat.cite.kindOption', 'Option')
}

/** Compact chip label such as "Artifact: Launch checklist" or "Task: Fix sync banner". */
export function formatNativeChatCitationChipLabel(
  citation: Pick<NativeChatCitation, 'kind' | 'title'>,
  t: Translate = translate
): string {
  const kindLabel = nativeChatCitationKindLabel(citation.kind, t)
  const cleanTitle = sanitizeSingleLine(citation.title)
  return t('components.native-chat.cite.chipLabel', '{{kind}}: {{title}}', {
    kind: kindLabel,
    title: cleanTitle
  })
}

/** Machine-friendly English kind tag for structured prompt context sent to the agent. */
function structuredKindTag(kind: NativeChatCitationKind): string {
  if (kind === 'artifact') {
    return 'Artifact'
  }
  if (kind === 'task') {
    return 'Task'
  }
  return 'Option'
}

/** Serialize one or more citations as a clean structured context block for the agent. */
export function formatNativeChatCitationBlock(citations: readonly NativeChatCitation[]): string {
  if (citations.length === 0) {
    return ''
  }
  const lines = citations.map((citation) => {
    const title = sanitizeSingleLine(citation.title)
    const parts: string[] = [`- ${structuredKindTag(citation.kind)}: ${title}`]
    if (citation.status) {
      parts.push(`[${sanitizeSingleLine(citation.status)}]`)
    }
    if (citation.subtitle) {
      parts.push(`(${sanitizeSingleLine(citation.subtitle)})`)
    }
    if (citation.url) {
      parts.push(`<${sanitizeSingleLine(citation.url)}>`)
    }
    const header = parts.join(' ')
    if (citation.excerpt) {
      const snippet = truncateExcerpt(citation.excerpt)
      if (snippet) {
        return `${header} — ${snippet}`
      }
    }
    return header
  })
  return ['[Cited context]', ...lines, '[/Cited context]'].join('\n')
}

/** Prepend structured citation context before the user's message on send. */
export function withNativeChatCitations(
  text: string,
  citations: readonly NativeChatCitation[]
): string {
  if (citations.length === 0) {
    return text
  }
  const block = formatNativeChatCitationBlock(citations)
  const trimmed = text.trim()
  return trimmed ? `${block}\n\n${text}` : block
}
