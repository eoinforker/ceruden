// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import type { WcagContrastResult } from './token-types'

export const HEX_COLOR_RE = /^#(?:[0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
export const ALIAS_RE = /^\{([a-zA-Z0-9._-]+)\}$/

function clampChannel(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.min(255, Math.round(value))) : 0
}

export function rgbToHex(rgb: readonly [number, number, number]): string {
  return `#${rgb.map((c) => clampChannel(c).toString(16).padStart(2, '0')).join('')}`
}

function hexToRgba(hex: string): [number, number, number, number] | null {
  const trimmed = hex.trim()
  if (!HEX_COLOR_RE.test(trimmed)) {
    return null
  }
  const clean = trimmed.slice(1)
  if (clean.length === 3 || clean.length === 4) {
    return [
      Number.parseInt(clean[0]! + clean[0]!, 16),
      Number.parseInt(clean[1]! + clean[1]!, 16),
      Number.parseInt(clean[2]! + clean[2]!, 16),
      clean.length === 4 ? Number.parseInt(clean[3]! + clean[3]!, 16) / 255 : 1
    ]
  }
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
    clean.length === 8 ? Number.parseInt(clean.slice(6, 8), 16) / 255 : 1
  ]
}

export function hexToRgb(hex: string): [number, number, number] | null {
  const rgba = hexToRgba(hex)
  return rgba ? [rgba[0], rgba[1], rgba[2]] : null
}

function hslToRgb(h: number, sPercent: number, lPercent: number): [number, number, number] {
  const hue = (((h % 360) + 360) % 360) / 360
  const s = Math.max(0, Math.min(100, sPercent)) / 100
  const l = Math.max(0, Math.min(100, lPercent)) / 100
  if (s === 0) {
    const v = clampChannel(l * 255)
    return [v, v, v]
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const hue2rgb = (t: number): number => {
    const tt = t < 0 ? t + 1 : t > 1 ? t - 1 : t
    if (tt < 1 / 6) {
      return p + (q - p) * 6 * tt
    }
    if (tt < 1 / 2) {
      return q
    }
    if (tt < 2 / 3) {
      return p + (q - p) * (2 / 3 - tt) * 6
    }
    return p
  }
  return [
    clampChannel(hue2rgb(hue + 1 / 3) * 255),
    clampChannel(hue2rgb(hue) * 255),
    clampChannel(hue2rgb(hue - 1 / 3) * 255)
  ]
}

function parseAlphaToken(raw: string | undefined): number | null {
  if (!raw) {
    return 1
  }
  const trimmed = raw.trim()
  const num = trimmed.endsWith('%')
    ? Number.parseFloat(trimmed.slice(0, -1)) / 100
    : Number.parseFloat(trimmed)
  return Number.isFinite(num) ? Math.max(0, Math.min(1, num)) : null
}

function parseCssColorToRgba(raw: string): [number, number, number, number] | null {
  const trimmed = raw.trim()
  if (!trimmed) {
    return null
  }
  if (HEX_COLOR_RE.test(trimmed)) {
    return hexToRgba(trimmed)
  }
  const rgbMatch =
    /^rgba?\(\s*([+-]?\d+(?:\.\d+)?%?)\s*[,\s]\s*([+-]?\d+(?:\.\d+)?%?)\s*[,\s]\s*([+-]?\d+(?:\.\d+)?%?)(?:\s*[,/]\s*([+-]?\d*(?:\.\d+)?%?))?\s*\)$/i.exec(
      trimmed
    )
  if (rgbMatch) {
    const alpha = parseAlphaToken(rgbMatch[4])
    if (alpha === null) {
      return null
    }
    const parseChan = (tok: string): number =>
      tok.endsWith('%')
        ? clampChannel((Number.parseFloat(tok.slice(0, -1)) / 100) * 255)
        : clampChannel(Number.parseFloat(tok))
    return [parseChan(rgbMatch[1]!), parseChan(rgbMatch[2]!), parseChan(rgbMatch[3]!), alpha]
  }
  const hslMatch =
    /^hsla?\(\s*([+-]?\d+(?:\.\d+)?)(?:deg)?\s*[,\s]\s*([+-]?\d+(?:\.\d+)?)%\s*[,\s]\s*([+-]?\d+(?:\.\d+)?)%(?:\s*[,/]\s*([+-]?\d*(?:\.\d+)?%?))?\s*\)$/i.exec(
      trimmed
    )
  if (hslMatch) {
    const alpha = parseAlphaToken(hslMatch[4])
    const h = Number.parseFloat(hslMatch[1]!)
    const s = Number.parseFloat(hslMatch[2]!)
    const l = Number.parseFloat(hslMatch[3]!)
    if (alpha === null || !Number.isFinite(h) || !Number.isFinite(s) || !Number.isFinite(l)) {
      return null
    }
    const [r, g, b] = hslToRgb(h, s, l)
    return [r, g, b, alpha]
  }
  return null
}

function resolveContrastPairRgb(
  fgRaw: string,
  bgRaw: string
): { fg: [number, number, number]; bg: [number, number, number] } | null {
  const fg = parseCssColorToRgba(fgRaw)
  const bg = parseCssColorToRgba(bgRaw)
  if (!fg || !bg || bg[3] < 1) {
    return null
  }
  const a = fg[3]
  const bgRgb: [number, number, number] = [bg[0], bg[1], bg[2]]
  const fgRgb: [number, number, number] =
    a >= 1
      ? [fg[0], fg[1], fg[2]]
      : [
          clampChannel(fg[0] * a + bg[0] * (1 - a)),
          clampChannel(fg[1] * a + bg[1] * (1 - a)),
          clampChannel(fg[2] * a + bg[2] * (1 - a))
        ]
  return { fg: fgRgb, bg: bgRgb }
}

export function parseCssColorToRgb(
  raw: string,
  options?: { readonly requireOpaque?: boolean }
): [number, number, number] | null {
  const rgba = parseCssColorToRgba(raw)
  if (!rgba || (options?.requireOpaque && rgba[3] < 0.98)) {
    return null
  }
  return [rgba[0], rgba[1], rgba[2]]
}

export function parseDtcgColorObjectToHex(value: unknown): string | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null
  }
  const obj = value as Record<string, unknown>
  if (typeof obj.alpha === 'number' && (!Number.isFinite(obj.alpha) || obj.alpha < 1)) {
    return null
  }
  if (typeof obj.hex === 'string' && HEX_COLOR_RE.test(obj.hex.trim())) {
    const rgba = hexToRgba(obj.hex.trim())
    return rgba && rgba[3] >= 1 ? rgbToHex([rgba[0], rgba[1], rgba[2]]) : null
  }
  if (obj.colorSpace === 'srgb' && Array.isArray(obj.components) && obj.components.length === 3) {
    const [r, g, b] = obj.components
    if (
      typeof r === 'number' &&
      typeof g === 'number' &&
      typeof b === 'number' &&
      Number.isFinite(r) &&
      Number.isFinite(g) &&
      Number.isFinite(b)
    ) {
      return rgbToHex([r * 255, g * 255, b * 255])
    }
  }
  return null
}

function relativeLuminance(rgb: readonly [number, number, number]): number {
  const toLinear = (channel: number) => {
    const s = channel / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  }
  return 0.2126 * toLinear(rgb[0]) + 0.7152 * toLinear(rgb[1]) + 0.0722 * toLinear(rgb[2])
}

function exactContrastRatioFromRgb(
  fg: readonly [number, number, number],
  bg: readonly [number, number, number]
): number {
  const l1 = relativeLuminance(fg)
  const l2 = relativeLuminance(bg)
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
}

function floorContrastRatio(exact: number): number {
  return Math.floor(exact * 100) / 100
}

export function computeWcagContrastRatio(fgHex: string, bgHex: string): number | null {
  const pair = resolveContrastPairRgb(fgHex, bgHex)
  return pair ? floorContrastRatio(exactContrastRatioFromRgb(pair.fg, pair.bg)) : null
}

export function suggestAccessibleColor(
  fgHex: string,
  bgHex: string,
  targetRatio = 4.5
): string | null {
  const pair = resolveContrastPairRgb(fgHex, bgHex)
  if (!pair || !Number.isFinite(targetRatio) || targetRatio <= 1) {
    return null
  }
  const { fg, bg } = pair
  if (exactContrastRatioFromRgb(fg, bg) >= targetRatio) {
    return rgbToHex(fg)
  }
  const searchRay = (
    endpoint: readonly [number, number, number]
  ): { hex: string; distance: number } | null => {
    if (exactContrastRatioFromRgb(endpoint, bg) < targetRatio) {
      return null
    }
    let lo = 0
    let hi = 1
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2
      const candidate: [number, number, number] = [
        clampChannel(fg[0] + (endpoint[0] - fg[0]) * mid),
        clampChannel(fg[1] + (endpoint[1] - fg[1]) * mid),
        clampChannel(fg[2] + (endpoint[2] - fg[2]) * mid)
      ]
      if (exactContrastRatioFromRgb(candidate, bg) >= targetRatio) {
        hi = mid
      } else {
        lo = mid
      }
    }
    let best: [number, number, number] = [
      clampChannel(fg[0] + (endpoint[0] - fg[0]) * hi),
      clampChannel(fg[1] + (endpoint[1] - fg[1]) * hi),
      clampChannel(fg[2] + (endpoint[2] - fg[2]) * hi)
    ]
    if (exactContrastRatioFromRgb(best, bg) < targetRatio) {
      best = [endpoint[0], endpoint[1], endpoint[2]]
    }
    const dr = best[0] - fg[0]
    const dg = best[1] - fg[1]
    const db = best[2] - fg[2]
    return { hex: rgbToHex(best), distance: 2 * dr * dr + 4 * dg * dg + 3 * db * db }
  }
  const darker = searchRay([0, 0, 0])
  const lighter = searchRay([255, 255, 255])
  if (darker && lighter) {
    return darker.distance <= lighter.distance ? darker.hex : lighter.hex
  }
  return darker?.hex ?? lighter?.hex ?? null
}

export function checkWcagContrast(
  fgHex: string,
  bgHex: string,
  targetRatio = 4.5
): WcagContrastResult | null {
  const pair = resolveContrastPairRgb(fgHex, bgHex)
  if (!pair) {
    return null
  }
  const foreground = rgbToHex(pair.fg)
  const background = rgbToHex(pair.bg)
  const exact = exactContrastRatioFromRgb(pair.fg, pair.bg)
  const ratio = floorContrastRatio(exact)
  const suggestedFg =
    exact < targetRatio
      ? (suggestAccessibleColor(foreground, background, targetRatio) ?? undefined)
      : undefined
  return {
    foreground,
    background,
    ratio,
    aaNormal: exact >= 4.5,
    aaLarge: exact >= 3,
    aaaNormal: exact >= 7,
    aaaLarge: exact >= 4.5,
    ...(suggestedFg ? { suggestedFg } : {})
  }
}
