export type GuideOrientation = 'horizontal' | 'vertical'

export type AlignmentGuide = {
  id: string
  orientation: GuideOrientation
  positionPx: number
  label?: string
  locked?: boolean
}

export type RulerTick = {
  positionPx: number
  major: boolean
  label?: string
}

export type RulerScaleMetrics = {
  majorStepPx: number
  minorStepPx: number
  ticks: RulerTick[]
}

export type GuideSnapResult = {
  positionPx: number
  snappedTo: number | null
  deltaPx: number
}

const MAJOR_STEP_CANDIDATES = [20, 50, 100, 200, 500, 1000] as const
const MAX_RULER_LENGTH_PX = 16000
const DEFAULT_SNAP_TOLERANCE_PX = 4

let guideSequence = 0

function nextGuideId(orientation: GuideOrientation): string {
  guideSequence += 1
  return `guide-${orientation === 'vertical' ? 'x' : 'y'}-${guideSequence}`
}

function roundCssPx(value: number): number {
  return Math.round(value * 2) / 2
}

function clampGuidePosition(value: number, maxPx?: number): number {
  const safe = Number.isFinite(value) ? value : 0
  const floored = Math.max(0, safe)
  if (typeof maxPx === 'number' && Number.isFinite(maxPx) && maxPx >= 0) {
    return roundCssPx(Math.min(maxPx, floored))
  }
  return roundCssPx(floored)
}

function chooseMajorStep(zoom: number, requestedMajor?: number): number {
  if (
    typeof requestedMajor === 'number' &&
    Number.isFinite(requestedMajor) &&
    requestedMajor >= 10
  ) {
    return Math.round(requestedMajor)
  }
  const safeZoom = Number.isFinite(zoom) && zoom > 0 ? zoom : 1
  const minVisualGap = 64
  for (const step of MAJOR_STEP_CANDIDATES) {
    if (step * safeZoom >= minVisualGap) {
      return step
    }
  }
  return MAJOR_STEP_CANDIDATES.at(-1) ?? 200
}

/** Compute CSS-pixel ticks for a horizontal or vertical Studio ruler. */
export function computeRulerTicks(
  lengthPx: number,
  options: {
    zoom?: number
    offsetPx?: number
    majorStepPx?: number
    minorDivisions?: number
  } = {}
): RulerScaleMetrics {
  const boundedLength = Math.max(
    0,
    Math.min(MAX_RULER_LENGTH_PX, Number.isFinite(lengthPx) ? lengthPx : 0)
  )
  const majorStepPx = chooseMajorStep(options.zoom ?? 1, options.majorStepPx)
  const divisions = Math.max(2, Math.min(10, Math.round(options.minorDivisions ?? 5)))
  const minorStepPx = Math.max(1, Math.round(majorStepPx / divisions))
  const offsetPx = Number.isFinite(options.offsetPx) ? (options.offsetPx ?? 0) : 0
  const ticks: RulerTick[] = []

  if (boundedLength <= 0) {
    return { majorStepPx, minorStepPx, ticks }
  }

  const startPos = Math.max(0, Math.floor(offsetPx / minorStepPx) * minorStepPx)
  const endPos = offsetPx + boundedLength

  for (let pos = startPos; pos <= endPos; pos += minorStepPx) {
    const relative = pos - offsetPx
    if (relative < 0 || relative > boundedLength) {
      continue
    }
    const major = pos % majorStepPx === 0
    ticks.push({
      positionPx: relative,
      major,
      ...(major ? { label: `${pos}` } : {})
    })
  }

  return { majorStepPx, minorStepPx, ticks }
}

/** Snap a CSS-pixel coordinate to the closest target within tolerance. */
export function snapToGuides(
  positionPx: number,
  targets: readonly number[],
  tolerancePx = DEFAULT_SNAP_TOLERANCE_PX
): GuideSnapResult {
  const safePos = Number.isFinite(positionPx) ? positionPx : 0
  const safeTolerance = Number.isFinite(tolerancePx) && tolerancePx >= 0 ? tolerancePx : 0
  let bestTarget: number | null = null
  let bestDistance = Number.POSITIVE_INFINITY

  for (const target of targets) {
    if (!Number.isFinite(target)) {
      continue
    }
    const distance = Math.abs(target - safePos)
    if (distance <= safeTolerance && distance < bestDistance) {
      bestDistance = distance
      bestTarget = target
    }
  }

  if (bestTarget === null) {
    return { positionPx: roundCssPx(safePos), snappedTo: null, deltaPx: 0 }
  }
  return {
    positionPx: roundCssPx(bestTarget),
    snappedTo: bestTarget,
    deltaPx: roundCssPx(bestTarget - safePos)
  }
}

/** Add a new horizontal or vertical alignment guide in CSS pixels. */
export function addGuide(
  guides: readonly AlignmentGuide[],
  input: {
    orientation: GuideOrientation
    positionPx: number
    label?: string
    locked?: boolean
    id?: string
    maxPx?: number
  }
): AlignmentGuide[] {
  const positionPx = clampGuidePosition(input.positionPx, input.maxPx)
  const id = input.id?.trim() || nextGuideId(input.orientation)
  const label = input.label?.trim()
  const guide: AlignmentGuide = {
    id,
    orientation: input.orientation,
    positionPx,
    ...(label ? { label } : {}),
    ...(input.locked ? { locked: true } : {})
  }
  return [...guides.filter((item) => item.id !== id), guide]
}

/** Move an existing unlocked alignment guide, optionally snapping to nearby targets. */
export function moveGuide(
  guides: readonly AlignmentGuide[],
  id: string,
  positionPx: number,
  options: {
    maxPx?: number
    snapTargets?: readonly number[]
    snapTolerancePx?: number
  } = {}
): AlignmentGuide[] {
  let changed = false
  const next = guides.map((guide) => {
    if (guide.id !== id || guide.locked) {
      return guide
    }
    const snapped = options.snapTargets?.length
      ? snapToGuides(positionPx, options.snapTargets, options.snapTolerancePx).positionPx
      : positionPx
    const clamped = clampGuidePosition(snapped, options.maxPx)
    if (clamped === guide.positionPx) {
      return guide
    }
    changed = true
    return { ...guide, positionPx: clamped }
  })
  return changed ? next : [...guides]
}

/** Remove an alignment guide by id. */
export function removeGuide(guides: readonly AlignmentGuide[], id: string): AlignmentGuide[] {
  const next = guides.filter((guide) => guide.id !== id)
  return next.length === guides.length ? [...guides] : next
}

function formatGuideLine(guide: AlignmentGuide, axisTotalPx?: number): string {
  const axis = guide.orientation === 'vertical' ? 'x' : 'y'
  const pct =
    typeof axisTotalPx === 'number' && Number.isFinite(axisTotalPx) && axisTotalPx > 0
      ? ` (${((guide.positionPx / axisTotalPx) * 100).toFixed(1)}%)`
      : ''
  const label = guide.label ? ` — ${guide.label.replace(/[\r\n]+/g, ' ').trim()}` : ''
  return `- ${axis}=${guide.positionPx}px${pct}${label}`
}

/** Serialize active alignment guides into a clean Markdown block for Studio agent prompts. */
export function formatGuidesForAgent(
  guides: readonly AlignmentGuide[],
  context: {
    pageUrl?: string
    viewportWidth?: number
    viewportHeight?: number
  } = {}
): string {
  if (guides.length === 0) {
    return ''
  }
  const vertical = guides
    .filter((guide) => guide.orientation === 'vertical')
    .sort((a, b) => a.positionPx - b.positionPx || a.id.localeCompare(b.id))
  const horizontal = guides
    .filter((guide) => guide.orientation === 'horizontal')
    .sort((a, b) => a.positionPx - b.positionPx || a.id.localeCompare(b.id))

  const lines: string[] = ['## Ceruden Studio Alignment Guides']
  if (context.pageUrl?.trim()) {
    lines.push(`Page: ${context.pageUrl.replace(/[\r\n]+/g, ' ').trim()}`)
  }
  if (context.viewportWidth && context.viewportHeight) {
    lines.push(
      `Viewport: ${Math.round(context.viewportWidth)}x${Math.round(context.viewportHeight)} CSS px`
    )
  }
  if (vertical.length > 0) {
    lines.push('', 'Vertical guides (columns / X axes):')
    for (const guide of vertical) {
      lines.push(formatGuideLine(guide, context.viewportWidth))
    }
  }
  if (horizontal.length > 0) {
    lines.push('', 'Horizontal guides (baselines / Y axes):')
    for (const guide of horizontal) {
      lines.push(formatGuideLine(guide, context.viewportHeight))
    }
  }
  return lines.join('\n')
}
