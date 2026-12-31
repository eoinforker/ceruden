// Adapted from nexu-io/open-design (Apache-2.0). Copyright 2026 Open Design contributors.
// Modified for Ceruden (2026): adapted to Electron webview / React 19 / Tailwind v4 tokens.
// See resources/licenses/open-design/LICENSE for full license text.

import type { ManualEditRect } from '../edit-mode/types'
import type {
  AnchorResolution,
  AnchorStatus,
  CommentAnchor,
  CommentAnchorCandidate,
  CommentThread
} from './types'

function normalizeText(value: string | undefined): string {
  return String(value ?? '')
    .replace(/\s+/g, ' ')
    .trim()
}

const SYNTHETIC_PATH_ID_RE = /^path-(?:body|\d+(?:-\d+)*)$/

function isFiniteRect(rect: ManualEditRect): boolean {
  return (
    Number.isFinite(rect.x) &&
    Number.isFinite(rect.y) &&
    Number.isFinite(rect.width) &&
    Number.isFinite(rect.height)
  )
}

function positionProximity(a: ManualEditRect | undefined, b: ManualEditRect | undefined): number {
  if (!a || !b || !isFiniteRect(a) || !isFiniteRect(b)) {
    return 0
  }
  const ax = a.x + a.width / 2
  const ay = a.y + a.height / 2
  const bx = b.x + b.width / 2
  const by = b.y + b.height / 2
  const distance = Math.hypot(ax - bx, ay - by)
  return Number.isFinite(distance) ? Math.max(0, 1 - distance / 400) : 0
}

function quoteMatches(want: string, actual: string): boolean {
  if (!want || !actual) {
    return false
  }
  return want === actual || actual.includes(want) || want.includes(actual)
}

/**
 * Resolve a persisted comment anchor against live DOM candidates:
 * - `anchored`: exact identity/selector/path match with consistent text context.
 * - `stale`: target moved (path/selector shifted) or its quoted copy changed, matched via drift scoring.
 * - `lost`: no candidate clears the drift threshold.
 */
export function resolveAnchorStatus(
  anchor: CommentAnchor,
  candidates: readonly CommentAnchorCandidate[]
): AnchorResolution {
  if (candidates.length === 0) {
    return { status: 'lost', candidate: null, score: 0 }
  }
  const wantId = normalizeText(anchor.elementId)
  const wantSelector = normalizeText(anchor.selector)
  const wantPath = normalizeText(anchor.path)
  const wantQuote = normalizeText(anchor.textQuote)
  const wantPrefix = normalizeText(anchor.textPrefix)
  const wantSuffix = normalizeText(anchor.textSuffix)

  const exactById = wantId
    ? candidates.find((c) => normalizeText(c.elementId) === wantId)
    : undefined
  if (exactById) {
    const actualQuote = normalizeText(exactById.textQuote)
    const textConsistent =
      !wantQuote || (Boolean(actualQuote) && quoteMatches(wantQuote, actualQuote))
    if (textConsistent) {
      return { status: 'anchored', candidate: exactById, score: 10 }
    }
    if (!SYNTHETIC_PATH_ID_RE.test(wantId)) {
      return { status: 'stale', candidate: exactById, score: 6 }
    }
  }

  let best: CommentAnchorCandidate | null = null
  let bestScore = 0
  let bestExact = false

  for (const candidate of candidates) {
    const candSelector = normalizeText(candidate.selector)
    const candPath = normalizeText(candidate.path)
    const candQuote = normalizeText(candidate.textQuote)
    const selectorMatch = Boolean(wantSelector && candSelector === wantSelector)
    const pathMatch = Boolean(wantPath && candPath === wantPath)
    const textMatch = quoteMatches(wantQuote, candQuote)

    if ((selectorMatch || pathMatch) && (!wantQuote || textMatch)) {
      const score = (selectorMatch ? 5 : 0) + (pathMatch ? 4 : 0) + (textMatch ? 2 : 0)
      if (!bestExact || score > bestScore) {
        best = candidate
        bestScore = score
        bestExact = true
      }
      continue
    }

    if (bestExact) {
      continue
    }

    let score = 0
    if (selectorMatch) {
      score += 3
    }
    if (pathMatch) {
      score += 2
    }
    if (textMatch) {
      score += 4
      if (wantPrefix && normalizeText(candidate.textPrefix) === wantPrefix) {
        score += 1.5
      }
      if (wantSuffix && normalizeText(candidate.textSuffix) === wantSuffix) {
        score += 1.5
      }
    }
    score += positionProximity(anchor.rect, candidate.rect)
    if (score > bestScore) {
      bestScore = score
      best = candidate
    }
  }

  if (best && bestExact) {
    return { status: 'anchored', candidate: best, score: bestScore }
  }
  if (best && bestScore >= 2.5) {
    return { status: 'stale', candidate: best, score: bestScore }
  }
  return { status: 'lost', candidate: null, score: 0 }
}

function statusTag(status: AnchorStatus | undefined): string {
  if (status === 'stale') {
    return 'moved'
  }
  if (status === 'lost') {
    return 'lost'
  }
  return 'anchored'
}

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

function pushCommentBody(lines: string[], prefix: string, body: string, indent: string): void {
  const trimmed = body.trim()
  if (!/[\r\n]/.test(trimmed)) {
    lines.push(`${prefix}${trimmed.replace(/`/g, '\\`')}`)
    return
  }
  const fence = '`'.repeat(Math.max(3, maxBacktickRun(trimmed) + 1))
  lines.push(prefix.trimEnd(), `${indent}${fence}text`)
  for (const line of trimmed.split(/\r\n|\r|\n/)) {
    lines.push(`${indent}${line}`)
  }
  lines.push(`${indent}${fence}`)
}

/** Format open anchored comment threads into a clean Markdown handoff for a Ceruden agent thread. */
export function formatCommentThreadsForAgent(
  threads: readonly CommentThread[],
  pageUrl: string,
  options: { includeResolved?: boolean; statuses?: Readonly<Record<string, AnchorStatus>> } = {}
): string {
  const selected = threads
    .filter((thread) => options.includeResolved || !thread.resolved)
    .sort((a, b) => a.number - b.number)
  if (selected.length === 0) {
    return ''
  }
  const lines: string[] = [
    '## Ceruden Studio review notes',
    `Page: ${sanitizeMdInline(pageUrl) || 'current page'}`,
    ''
  ]
  for (const thread of selected) {
    const status = options.statuses?.[thread.id] ?? thread.status
    const target = formatMdCode(thread.anchor.selector || thread.anchor.path || 'page')
    lines.push(`### #${thread.number} · ${target} (${statusTag(status)})`)
    const quote = sanitizeMdInline(normalizeText(thread.anchor.textQuote))
    if (quote) {
      lines.push(`> "${quote}"`)
    }
    const author = sanitizeMdInline(thread.author) || 'Reviewer'
    pushCommentBody(lines, `- **${author}**: `, thread.body, '  ')
    for (const reply of thread.replies) {
      const replyAuthor = sanitizeMdInline(reply.author) || 'Reviewer'
      pushCommentBody(lines, `  - **${replyAuthor}**: `, reply.body, '    ')
    }
    lines.push('')
  }
  return lines.join('\n').trim()
}
