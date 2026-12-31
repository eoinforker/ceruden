import { camelToKebab } from './css-sanitize'
import type { CollapsedTargetEdits } from './source-patches'
import type { ManualEditPatch, ManualEditStyleProp } from './types'

function maxBacktickRun(value: string): number {
  let max = 0
  let cur = 0
  for (let i = 0; i < value.length; i += 1) {
    if (value[i] === '`') {
      cur += 1
      if (cur > max) {
        max = cur
      }
    } else {
      cur = 0
    }
  }
  return max
}

function sanitizeMdInline(value: string): string {
  return value
    .replace(/[\r\n]+/g, ' ')
    .replace(/`/g, '\\`')
    .trim()
}

function formatMdCode(value: string): string {
  const flat = value.replace(/[\r\n]+/g, ' ').trim()
  const run = maxBacktickRun(flat)
  const ticks = '`'.repeat(run + 1)
  const pad = run > 0 && (flat.startsWith('`') || flat.endsWith('`')) ? ' ' : ''
  return `${ticks}${pad}${flat}${pad}${ticks}`
}

/** Format collapsed visual edits into a concise Markdown prompt for an agent thread. */
export function formatCollapsedEditsForAgent(
  collapsed: readonly CollapsedTargetEdits[],
  pageUrl: string
): string {
  if (collapsed.length === 0) {
    return ''
  }
  const safePageUrl = sanitizeMdInline(pageUrl) || 'current page'
  const lines: string[] = [
    '## Ceruden Studio edits',
    `Page: ${safePageUrl}`,
    '',
    'Apply these visual and copy updates to the matching source components (preserving design tokens where available):',
    ''
  ]
  for (const entry of collapsed) {
    const safeLabel = sanitizeMdInline(entry.label)
    const safeSelector = formatMdCode(entry.selector)
    const heading = safeLabel ? `${safeLabel} (${safeSelector})` : safeSelector
    lines.push(`### ${heading}`)
    if (entry.text) {
      lines.push(
        `- Text: ${JSON.stringify(entry.text.previous)} -> ${JSON.stringify(entry.text.value)}`
      )
    }
    const props = (Object.entries(entry.styles) as [ManualEditStyleProp, string][]).sort(
      ([a], [b]) => a.localeCompare(b)
    )
    if (props.length > 0) {
      const bodyLines = props.map(([prop, value]) => `${camelToKebab(prop)}: ${value};`)
      const fence = '`'.repeat(Math.max(3, maxBacktickRun(bodyLines.join('\n')) + 1))
      lines.push(`${fence}css`, ...bodyLines, fence)
    }
    lines.push('')
  }
  return lines.join('\n').trim()
}

export type SourcePatchFormatInput = readonly ManualEditPatch[]
