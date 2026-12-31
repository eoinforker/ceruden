import { extractKeyframes, formatMotionBriefForAgent } from './motion-capture-brief'

export { extractKeyframes, formatMotionBriefForAgent }

export type PointerEventKind = 'move' | 'click' | 'hover' | 'scroll' | 'glitch'

export type PointerSample = {
  tMs: number
  x: number
  y: number
  selector: string
  label?: string
  kind: PointerEventKind
}

export type TranscriptSegment = {
  id: string
  startMs: number
  endMs: number
  text: string
  confidence?: number
}

export type MotionKeyframeReason = 'click' | 'glitch' | 'narration-anchor' | 'dwell' | 'boundary'

export type MotionKeyframe = {
  index: number
  tMs: number
  x: number
  y: number
  selector: string
  label?: string
  kind: PointerEventKind
  narration: string
  reason: MotionKeyframeReason
}

export type MotionCaptureSession = {
  id: string
  pageUrl: string
  viewportWidth: number
  viewportHeight: number
  startedAt: number
  endedAt: number | null
  status: 'recording' | 'stopped'
  samples: PointerSample[]
  transcript: TranscriptSegment[]
}

const MAX_POINTER_SAMPLES = 1000
const MAX_TRANSCRIPT_SEGMENTS = 200
const MOVE_THROTTLE_MS = 16
const MOVE_MIN_DISTANCE_PX = 4

let sessionSequence = 0
let segmentSequence = 0

function nextSessionId(): string {
  sessionSequence += 1
  return `motion-${sessionSequence}`
}

function nextSegmentId(): string {
  segmentSequence += 1
  return `seg-${segmentSequence}`
}

/** Start a new narrated voice + pointer motion capture session. */
export function startSession(input: {
  pageUrl: string
  viewportWidth?: number
  viewportHeight?: number
  startedAt?: number
  id?: string
}): MotionCaptureSession {
  return {
    id: input.id?.trim() || nextSessionId(),
    pageUrl: input.pageUrl.trim(),
    viewportWidth: Math.max(0, Math.round(input.viewportWidth ?? 1440)),
    viewportHeight: Math.max(0, Math.round(input.viewportHeight ?? 900)),
    startedAt: input.startedAt ?? Date.now(),
    endedAt: null,
    status: 'recording',
    samples: [],
    transcript: []
  }
}

/** Stop an active motion capture session and stamp its end timestamp. */
export function stopSession(
  session: MotionCaptureSession,
  endedAt = Date.now()
): MotionCaptureSession {
  if (session.status === 'stopped') {
    return session
  }
  return {
    ...session,
    status: 'stopped',
    endedAt: Math.max(session.startedAt, endedAt)
  }
}

/** Record a pointer sample correlated to the session timeline. */
export function recordPointerSample(
  session: MotionCaptureSession,
  input: {
    x: number
    y: number
    selector: string
    label?: string
    kind?: PointerEventKind
    timestamp?: number
    tMs?: number
  }
): MotionCaptureSession {
  if (session.status !== 'recording') {
    return session
  }
  const kind: PointerEventKind = input.kind ?? 'move'
  const rawT =
    typeof input.tMs === 'number' && Number.isFinite(input.tMs)
      ? input.tMs
      : (input.timestamp ?? Date.now()) - session.startedAt
  const tMs = Math.max(0, Math.round(rawT))
  const x = Math.round(Number.isFinite(input.x) ? input.x : 0)
  const y = Math.round(Number.isFinite(input.y) ? input.y : 0)
  const selector = input.selector.trim() || 'body'
  const label = input.label?.trim()

  const prev = session.samples.at(-1)
  if (kind === 'move' && prev && prev.kind === 'move') {
    const dt = tMs - prev.tMs
    const dist = Math.hypot(x - prev.x, y - prev.y)
    if (dt < MOVE_THROTTLE_MS && dist < MOVE_MIN_DISTANCE_PX && selector === prev.selector) {
      return session
    }
  }

  const sample: PointerSample = {
    tMs,
    x,
    y,
    selector,
    ...(label ? { label } : {}),
    kind
  }

  return {
    ...session,
    samples: [...session.samples, sample].slice(-MAX_POINTER_SAMPLES)
  }
}

/** Record a spoken voice narration transcript segment against the session timeline. */
export function recordTranscriptSegment(
  session: MotionCaptureSession,
  input: {
    text: string
    startMs?: number
    endMs?: number
    timestamp?: number
    confidence?: number
    id?: string
  }
): MotionCaptureSession {
  const text = input.text.replace(/\s+/g, ' ').trim()
  if (!text) {
    return session
  }
  const fallbackStart =
    typeof input.timestamp === 'number'
      ? Math.max(0, Math.round(input.timestamp - session.startedAt))
      : (session.samples.at(-1)?.tMs ?? 0)
  const startMs =
    typeof input.startMs === 'number' && Number.isFinite(input.startMs)
      ? Math.max(0, Math.round(input.startMs))
      : fallbackStart
  const endMs =
    typeof input.endMs === 'number' && Number.isFinite(input.endMs)
      ? Math.max(startMs, Math.round(input.endMs))
      : startMs + Math.max(400, text.length * 45)

  const segment: TranscriptSegment = {
    id: input.id?.trim() || nextSegmentId(),
    startMs,
    endMs,
    text,
    ...(typeof input.confidence === 'number' && Number.isFinite(input.confidence)
      ? { confidence: Math.max(0, Math.min(1, input.confidence)) }
      : {})
  }

  return {
    ...session,
    transcript: [...session.transcript, segment]
      .sort((a, b) => a.startMs - b.startMs)
      .slice(-MAX_TRANSCRIPT_SEGMENTS)
  }
}
