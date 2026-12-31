import type {
  MotionCaptureSession,
  MotionKeyframe,
  PointerSample,
  TranscriptSegment
} from './motion-capture'

const DWELL_THRESHOLD_MS = 450

function findNearestSample(
  samples: readonly PointerSample[],
  targetMs: number
): PointerSample | null {
  if (samples.length === 0) {
    return null
  }
  let best = samples[0]
  let bestDelta = Math.abs(best.tMs - targetMs)
  for (const sample of samples) {
    const delta = Math.abs(sample.tMs - targetMs)
    if (delta < bestDelta) {
      bestDelta = delta
      best = sample
    }
  }
  return best
}

function narrationNearTime(segments: readonly TranscriptSegment[], tMs: number): string {
  const overlapping = segments.filter((seg) => tMs >= seg.startMs - 500 && tMs <= seg.endMs + 500)
  if (overlapping.length > 0) {
    return overlapping.map((seg) => seg.text).join(' ')
  }
  let closest: TranscriptSegment | null = null
  let bestDist = 1500
  for (const seg of segments) {
    const mid = (seg.startMs + seg.endMs) / 2
    const dist = Math.abs(mid - tMs)
    if (dist < bestDist) {
      bestDist = dist
      closest = seg
    }
  }
  return closest?.text ?? ''
}

/** Correlate pointer timeline samples with spoken transcript segments into concise keyframes. */
export function extractKeyframes(
  session: MotionCaptureSession,
  options: { maxKeyframes?: number } = {}
): MotionKeyframe[] {
  const maxKeyframes = Math.max(1, Math.min(24, Math.round(options.maxKeyframes ?? 8)))
  const samples = [...session.samples].sort((a, b) => a.tMs - b.tMs)
  const candidates: Omit<MotionKeyframe, 'index'>[] = []

  for (const seg of session.transcript) {
    const midMs = Math.round((seg.startMs + seg.endMs) / 2)
    const anchor = findNearestSample(samples, midMs)
    candidates.push({
      tMs: anchor?.tMs ?? seg.startMs,
      x: anchor?.x ?? 0,
      y: anchor?.y ?? 0,
      selector: anchor?.selector ?? 'body',
      ...(anchor?.label ? { label: anchor.label } : {}),
      kind: anchor?.kind ?? 'hover',
      narration: seg.text,
      reason: 'narration-anchor'
    })
  }

  for (let i = 0; i < samples.length; i += 1) {
    const sample = samples[i]
    if (sample.kind === 'glitch' || sample.kind === 'click') {
      candidates.push({
        tMs: sample.tMs,
        x: sample.x,
        y: sample.y,
        selector: sample.selector,
        ...(sample.label ? { label: sample.label } : {}),
        kind: sample.kind,
        narration: narrationNearTime(session.transcript, sample.tMs),
        reason: sample.kind === 'glitch' ? 'glitch' : 'click'
      })
      continue
    }
    const next = samples[i + 1]
    if (next && next.tMs - sample.tMs >= DWELL_THRESHOLD_MS) {
      candidates.push({
        tMs: sample.tMs,
        x: sample.x,
        y: sample.y,
        selector: sample.selector,
        ...(sample.label ? { label: sample.label } : {}),
        kind: sample.kind,
        narration: narrationNearTime(session.transcript, sample.tMs),
        reason: 'dwell'
      })
    }
  }

  if (candidates.length === 0 && samples.length > 0) {
    const first = samples[0]
    const last = samples.at(-1) ?? first
    candidates.push({
      tMs: first.tMs,
      x: first.x,
      y: first.y,
      selector: first.selector,
      ...(first.label ? { label: first.label } : {}),
      kind: first.kind,
      narration: narrationNearTime(session.transcript, first.tMs),
      reason: 'boundary'
    })
    if (last !== first) {
      candidates.push({
        tMs: last.tMs,
        x: last.x,
        y: last.y,
        selector: last.selector,
        ...(last.label ? { label: last.label } : {}),
        kind: last.kind,
        narration: narrationNearTime(session.transcript, last.tMs),
        reason: 'boundary'
      })
    }
  }

  candidates.sort((a, b) => a.tMs - b.tMs)
  const deduped: Omit<MotionKeyframe, 'index'>[] = []
  for (const item of candidates) {
    const prev = deduped.at(-1)
    if (
      prev &&
      Math.abs(prev.tMs - item.tMs) < 120 &&
      prev.selector === item.selector &&
      prev.narration === item.narration
    ) {
      continue
    }
    deduped.push(item)
  }

  return deduped.slice(0, maxKeyframes).map((item, idx) => ({ ...item, index: idx + 1 }))
}

function formatSeconds(tMs: number): string {
  return `${(tMs / 1000).toFixed(2)}s`
}

/** Format a narrated voice + pointer motion capture session into an actionable agent brief. */
export function formatMotionBriefForAgent(
  session: MotionCaptureSession,
  options: { maxKeyframes?: number } = {}
): string {
  const keyframes = extractKeyframes(session, options)
  if (keyframes.length === 0 && session.transcript.length === 0) {
    return ''
  }
  const durationMs =
    session.endedAt !== null
      ? Math.max(0, session.endedAt - session.startedAt)
      : Math.max(session.samples.at(-1)?.tMs ?? 0, session.transcript.at(-1)?.endMs ?? 0)

  const lines: string[] = [
    '## Ceruden Studio Narrated Motion Capture',
    `Page: ${session.pageUrl || 'current page'}`,
    `Viewport: ${session.viewportWidth}x${session.viewportHeight} · Duration: ${formatSeconds(durationMs)}`,
    ''
  ]

  if (keyframes.length > 0) {
    lines.push('### Correlated Keyframes')
    for (const frame of keyframes) {
      const target = frame.label
        ? `${frame.label} (\`${frame.selector}\`)`
        : `\`${frame.selector}\``
      const speech = frame.narration ? ` — "${frame.narration}"` : ''
      lines.push(
        `${frame.index}. [${formatSeconds(frame.tMs)}] (${frame.x}, ${frame.y}) ${frame.reason} on ${target}${speech}`
      )
    }
    lines.push('')
  }

  if (session.transcript.length > 0) {
    lines.push('### Full Narration Transcript')
    for (const seg of session.transcript) {
      lines.push(`- [${formatSeconds(seg.startMs)}–${formatSeconds(seg.endMs)}] ${seg.text}`)
    }
  }

  return lines.join('\n').trim()
}
