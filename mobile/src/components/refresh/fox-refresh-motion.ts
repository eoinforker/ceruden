/** The refresh drawing's maths, all worklets: points down from the list's top edge, `pull` being the open gap. */

export const FOX_SIZE = 36
// About where UIRefreshControl fires; the snap itself follows `refreshing`, never this estimate.
export const FULL_PULL = 120
export const LINE_BAND = 72
export const LINE_BASE = 52
// From the mark's centre to its chin or its ears.
const HALF_MARK = (26 / 60) * FOX_SIZE
const LINE_INSET = 6
const BULGE = 15
const LINE_POINTS = 36

function clamp01(value: number): number {
  'worklet'
  return Math.min(1, Math.max(0, value))
}

function smooth(value: number, from: number, to: number): number {
  'worklet'
  const t = clamp01((value - from) / (to - from))
  return t * t * (3 - 2 * t)
}

/** 0 at rest, 1 at full pull, and a little more past it. */
export function stretchAt(pull: number): number {
  'worklet'
  return pull <= FULL_PULL
    ? clamp01(pull / FULL_PULL) ** 1.2
    : 1 + 0.18 * (1 - Math.exp((FULL_PULL - pull) / 90))
}

function bulgeAt(pull: number): number {
  'worklet'
  return BULGE * stretchAt(pull)
}

/** How much of the mark has come through the line. */
export function grownAt(pull: number): number {
  'worklet'
  return smooth(pull, 12, 66)
}

// Positive stretch is tall and thin, negative the squash; 0 is exactly 1:1.
export function stretchX(stretch: number): number {
  'worklet'
  return stretch >= 0 ? 1 - 0.4 * stretch : 1 - 0.85 * stretch
}

export function stretchY(stretch: number): number {
  'worklet'
  return stretch >= 0 ? 1 + 0.8 * stretch : 1 + 0.7 * stretch
}

export function lineY(pull: number): number {
  'worklet'
  return pull - LINE_INSET
}

/** The mark's centre: standing on the line at `lift` 0, floating mid-gap at 1. */
export function markY(pull: number, lift: number): number {
  'worklet'
  const chin = lineY(pull) - bulgeAt(pull) + 1
  const standing = chin - HALF_MARK * stretchY(stretchAt(pull)) * grownAt(pull)
  return standing + (lineY(pull) / 2 - standing) * lift
}

/** The hairline: bulged by the pull while attached, then recoiling as `ripple` runs from 0 to 1. */
export function linePath(width: number, pull: number, attached: boolean, ripple: number): string {
  'worklet'
  const middle = width / 2
  const left = 1 - ripple
  const rippling = ripple > 0 && ripple < 1
  const bulge = attached ? bulgeAt(pull) : rippling ? BULGE * Math.cos(ripple * 14) * left ** 4 : 0
  const waves = !attached && rippling ? 4.5 * left ** 2 * clamp01(ripple * 12) : 0
  // The skin draws in round the mark's foot as it tightens.
  const reach = 78 - 30 * clamp01(pull / FULL_PULL)
  let path = ''
  let lastX = 0
  let lastY = 0
  for (let i = 0; i <= LINE_POINTS; i++) {
    const x = (width * i) / LINE_POINTS
    const away = Math.abs(x - middle)
    const skin = bulge / (1 + (away / (reach * 0.5)) ** 2) - bulge * 0.04
    const wave = waves * Math.sin(away / 13 - ripple * 26) * (1 - 0.7 * (away / middle))
    const y = LINE_BASE - Math.max(skin, bulge > 0 ? 0 : skin) + wave
    if (i === 0) {
      path = `M0 ${y.toFixed(2)}`
    } else {
      path += `Q${lastX.toFixed(1)} ${lastY.toFixed(2)} ${((lastX + x) / 2).toFixed(1)} ${((lastY + y) / 2).toFixed(2)}`
    }
    lastX = x
    lastY = y
  }
  return `${path}L${lastX.toFixed(1)} ${lastY.toFixed(2)}`
}
