// Clean-room MIT helpers for numbered rectangular region comments on Ceruden artifacts.

export type ArtifactRegionCommentStatus = 'open' | 'resolved'

export type ArtifactRegionKind = 'screenshot' | 'mockup' | 'diff' | 'markdown' | 'html' | 'artifact'

export type ArtifactRegionDraft = {
  readonly xPct: number
  readonly yPct: number
  readonly wPct: number
  readonly hPct: number
}

export type ArtifactRegionComment = ArtifactRegionDraft & {
  readonly id: string
  readonly note: string
  readonly status: ArtifactRegionCommentStatus
  readonly createdAt?: number
}

export type FormatArtifactRegionCommentsOptions = {
  readonly artifactTitle?: string
  readonly artifactUrl?: string
  readonly artifactKind?: ArtifactRegionKind
  readonly includeResolved?: boolean
}

const MAX_SERIALIZED_COMMENTS = 100
const MIN_REGION_PCT = 2
const FALLBACK_BOX_PCT = 8

let nextGeneratedPinId = 1

export function clampRegionPct(value: number): number {
  if (!Number.isFinite(value)) {
    return 0
  }
  const clamped = Math.min(100, Math.max(0, value))
  return Math.round(clamped * 100) / 100
}

export function normalizeRegionRect(
  startX: number,
  startY: number,
  endX: number,
  endY: number
): ArtifactRegionDraft {
  const sx = clampRegionPct(startX)
  const sy = clampRegionPct(startY)
  const ex = clampRegionPct(endX)
  const ey = clampRegionPct(endY)
  const left = Math.min(sx, ex)
  const top = Math.min(sy, ey)
  const rawW = Math.abs(ex - sx)
  const rawH = Math.abs(ey - sy)
  const isTinyClick = rawW < MIN_REGION_PCT && rawH < MIN_REGION_PCT
  const width = isTinyClick ? FALLBACK_BOX_PCT : Math.max(MIN_REGION_PCT, rawW)
  const height = isTinyClick ? FALLBACK_BOX_PCT : Math.max(MIN_REGION_PCT, rawH)
  const xPct = clampRegionPct(Math.min(left, 100 - width))
  const yPct = clampRegionPct(Math.min(top, 100 - height))
  return {
    xPct,
    yPct,
    wPct: clampRegionPct(Math.min(width, 100 - xPct)),
    hPct: clampRegionPct(Math.min(height, 100 - yPct))
  }
}

export function createRegionCommentId(prefix = 'pin'): string {
  const id = `${prefix}-${Date.now().toString(36)}-${nextGeneratedPinId}`
  nextGeneratedPinId += 1
  return id
}

export function createRegionComment(
  comments: readonly ArtifactRegionComment[],
  draft: ArtifactRegionDraft,
  note: string,
  options?: { readonly id?: string; readonly now?: number }
): ArtifactRegionComment[] {
  const trimmed = note.trim()
  if (!trimmed) {
    return [...comments]
  }
  const xPct = clampRegionPct(draft.xPct)
  const yPct = clampRegionPct(draft.yPct)
  const wPct = clampRegionPct(Math.min(Math.max(MIN_REGION_PCT, draft.wPct), 100 - xPct))
  const hPct = clampRegionPct(Math.min(Math.max(MIN_REGION_PCT, draft.hPct), 100 - yPct))
  const next: ArtifactRegionComment = {
    id: options?.id ?? createRegionCommentId(),
    xPct,
    yPct,
    wPct,
    hPct,
    note: trimmed,
    status: 'open',
    createdAt: options?.now ?? Date.now()
  }
  return [...comments, next]
}

export function updateRegionCommentNote(
  comments: readonly ArtifactRegionComment[],
  id: string,
  note: string
): ArtifactRegionComment[] {
  const trimmed = note.trim()
  if (!trimmed) {
    return [...comments]
  }
  return comments.map((item) => (item.id === id ? { ...item, note: trimmed } : item))
}

export function toggleRegionCommentStatus(
  comments: readonly ArtifactRegionComment[],
  id: string
): ArtifactRegionComment[] {
  return comments.map((item) =>
    item.id === id ? { ...item, status: item.status === 'open' ? 'resolved' : 'open' } : item
  )
}

export function deleteRegionComment(
  comments: readonly ArtifactRegionComment[],
  id: string
): ArtifactRegionComment[] {
  return comments.filter((item) => item.id !== id)
}

export function serializeArtifactRegionComments(
  comments: readonly ArtifactRegionComment[]
): string {
  const bounded = comments.slice(0, MAX_SERIALIZED_COMMENTS).map((item) => ({
    id: item.id,
    xPct: clampRegionPct(item.xPct),
    yPct: clampRegionPct(item.yPct),
    wPct: clampRegionPct(item.wPct),
    hPct: clampRegionPct(item.hPct),
    note: item.note,
    status: item.status
  }))
  return JSON.stringify(bounded)
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function parseArtifactRegionComments(raw: string): ArtifactRegionComment[] {
  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(parsed)) {
    return []
  }
  const results: ArtifactRegionComment[] = []
  for (const entry of parsed) {
    if (results.length >= MAX_SERIALIZED_COMMENTS || !isRecord(entry)) {
      continue
    }
    const id = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : null
    const note = typeof entry.note === 'string' && entry.note.trim() ? entry.note.trim() : null
    const xPct = typeof entry.xPct === 'number' ? clampRegionPct(entry.xPct) : null
    const yPct = typeof entry.yPct === 'number' ? clampRegionPct(entry.yPct) : null
    const wPct = typeof entry.wPct === 'number' ? clampRegionPct(entry.wPct) : null
    const hPct = typeof entry.hPct === 'number' ? clampRegionPct(entry.hPct) : null
    const status: ArtifactRegionCommentStatus = entry.status === 'resolved' ? 'resolved' : 'open'
    if (
      id === null ||
      note === null ||
      xPct === null ||
      yPct === null ||
      wPct === null ||
      hPct === null
    ) {
      continue
    }
    results.push({
      id,
      xPct,
      yPct,
      wPct: clampRegionPct(Math.min(Math.max(MIN_REGION_PCT, wPct), 100 - xPct)),
      hPct: clampRegionPct(Math.min(Math.max(MIN_REGION_PCT, hPct), 100 - yPct)),
      note,
      status
    })
  }
  return results
}

function formatPct(value: number): string {
  const rounded = Math.round(clampRegionPct(value) * 10) / 10
  return `${rounded}%`
}

export function formatArtifactRegionCommentsForAgent(
  comments: readonly ArtifactRegionComment[],
  options?: FormatArtifactRegionCommentsOptions
): string {
  const includeResolved = options?.includeResolved === true
  const selected = comments.filter((item) => includeResolved || item.status === 'open')
  if (selected.length === 0) {
    return ''
  }
  const kindLabel = options?.artifactKind ?? 'artifact'
  const headerLines = [
    `Ceruden Artifact Region Feedback (${kindLabel})`,
    ...(options?.artifactTitle ? [`Artifact: ${options.artifactTitle}`] : []),
    ...(options?.artifactUrl ? [`URL: ${options.artifactUrl}`] : []),
    `Pinned regions (${selected.length}):`
  ]
  const pinLines = selected.map((pin, idx) => {
    const coords = `x=${formatPct(pin.xPct)}, y=${formatPct(pin.yPct)}, w=${formatPct(pin.wPct)}, h=${formatPct(pin.hPct)}`
    return `${idx + 1}. [${coords}] (${pin.status}): ${pin.note}`
  })
  return [
    ...headerLines,
    '',
    ...pinLines,
    '',
    'Address each pinned region while preserving the surrounding layout and design tokens.'
  ].join('\n')
}
