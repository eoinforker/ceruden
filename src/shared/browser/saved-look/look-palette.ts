import { contrastRatio, hexToRgb } from '../../color/rgba-contrast'
import type { LookColor } from './look-file'
import type { PageMeasurements } from './page-measurements'

const HUES: readonly [number, string][] = [
  [15, 'Red'],
  [45, 'Orange'],
  [70, 'Yellow'],
  [165, 'Green'],
  [195, 'Teal'],
  [255, 'Blue'],
  [290, 'Purple'],
  [345, 'Pink'],
  [360, 'Red']
]

const contrast = (a: string, b: string): number => contrastRatio(hexToRgb(a), hexToRgb(b))
const channelsOf = (value: string): [number, number, number] => {
  const [r, g, b] = hexToRgb(value)
  return [r, g, b]
}
const vividness = (value: string): number => {
  const parts = channelsOf(value)
  return Math.max(...parts) - Math.min(...parts)
}
export const isVivid = (value: string): boolean => vividness(value) >= 48
export const distance = (a: string, b: string): number => {
  const other = channelsOf(b)
  return Math.hypot(...channelsOf(a).map((part, at) => part - (other[at] ?? 0)))
}

function hueName(value: string): string {
  if (!isVivid(value)) {
    const light = Math.max(...channelsOf(value))
    return light < 32 ? 'Black' : light > 240 ? 'White' : 'Gray'
  }
  const [r, g, b] = channelsOf(value)
  const high = Math.max(r, g, b)
  const spread = high - Math.min(r, g, b)
  const turn =
    high === r
      ? ((g - b) / spread + 6) % 6
      : high === g
        ? (b - r) / spread + 2
        : (r - g) / spread + 4
  return HUES.find(([end]) => turn * 60 <= end)?.[1] ?? 'Red'
}

class Palette {
  readonly colors: LookColor[] = []

  add(id: string, name: string, value: string, uses?: number): LookColor {
    const made = uses === undefined ? { id, name, value } : { id, name, value, uses }
    this.colors.push(made)
    return made
  }

  nearest(value: string, within: number): LookColor | undefined {
    return this.colors
      .filter((color) => distance(color.value, value) <= within)
      .toSorted((a, b) => distance(a.value, value) - distance(b.value, value))[0]
  }

  /** The id for a color a piece uses, naming it when no role already covers it. */
  idFor(value: string, uses?: number): string {
    const near = this.nearest(value, 10)
    if (near) {
      return near.id
    }
    const hue = hueName(value)
    let turn = 1
    let id = hue.toLowerCase()
    while (this.colors.some((color) => color.id === id)) {
      turn += 1
      id = `${hue.toLowerCase()}-${turn}`
    }
    return this.add(id, turn === 1 ? hue : `${hue} ${turn}`, value, uses).id
  }
}

function pickAccent(page: PageMeasurements, background: string): string | null {
  const filled = page.buttons.filter(
    (button) => button.fill !== null && distance(button.fill, background) > 24
  )
  const mostUsed = page.colors
    .filter(({ value }) => isVivid(value) && distance(value, background) > 24)
    .toSorted((a, b) => b.action * 20 + b.uses - (a.action * 20 + a.uses))[0]
  return (
    filled.find(({ fill }) => fill !== null && isVivid(fill))?.fill ??
    mostUsed?.value ??
    filled.toSorted(
      (a, b) =>
        contrast(b.fill ?? background, background) - contrast(a.fill ?? background, background)
    )[0]?.fill ??
    null
  )
}

export function buildPalette(page: PageMeasurements): { palette: Palette; accent: string } {
  const palette = new Palette()
  const usesOf = (value: string): number | undefined =>
    page.colors.find((color) => color.value === value)?.uses
  const background = page.page
  palette.add('page', 'Page', background, usesOf(background))

  const inks = page.colors.filter(({ text }) => text > 0).toSorted((a, b) => b.text - a.text)
  const ink =
    inks.find(({ value }) => contrast(value, background) >= 7) ??
    inks.find(({ value }) => contrast(value, background) >= 4.5)
  const text = ink?.value ?? (contrast('#111111', background) > 7 ? '#111111' : '#f5f5f5')
  const surface = page.colors
    .filter(
      ({ area, action, value }) =>
        area > 0 &&
        action === 0 &&
        !isVivid(value) &&
        value !== background &&
        contrast(value, text) >= 4.5
    )
    .toSorted((a, b) => b.area - a.area)[0]
  if (surface) {
    palette.add('surface', 'Surface', surface.value, surface.uses)
  }
  palette.add('text', 'Text', text, ink?.uses)
  const muted = inks.find(
    ({ value }) =>
      !isVivid(value) &&
      distance(value, text) > 24 &&
      contrast(value, background) >= 2.5 &&
      contrast(value, background) < contrast(text, background)
  )
  if (muted) {
    palette.add('muted', 'Quiet text', muted.value, muted.uses)
  }
  const line = page.colors
    .filter(({ border, value }) => border > 0 && !isVivid(value) && value !== text)
    .toSorted((a, b) => b.border - a.border)[0]
  if (line) {
    palette.add('line', 'Lines', line.value, line.uses)
  }
  const accent = pickAccent(page, background) ?? text
  palette.add('accent', 'Accent', accent, usesOf(accent))
  const onAccent =
    page.buttons.find((button) => button.fill === accent && contrast(button.text, accent) >= 2.5)
      ?.text ?? (contrast('#ffffff', accent) >= 3 ? '#ffffff' : '#111111')
  palette.add('onAccent', 'On accent', onAccent)
  return { palette, accent }
}
