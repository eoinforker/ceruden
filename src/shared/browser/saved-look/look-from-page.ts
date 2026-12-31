import { LookFamily, PILL_CORNER, type LookPiece } from './look-file'
import { buildPalette, distance, isVivid } from './look-palette'
import type { LookTokens, MeasuredPiece, MeasuredText, PageMeasurements } from './page-measurements'

type Fallback = LookTokens['type'][number]['fallback']

const SYSTEM_FONT = /^(-apple-system|blinkmacsystemfont|system-ui|ui-sans-serif|ui-rounded)$/i
const GENERIC_FONT =
  /^(sans-serif|serif|monospace|cursive|fantasy|math|emoji|ui-serif|ui-monospace)$/i
function readableFamily(measured: MeasuredText): { family: string; fallback: Fallback } {
  const stack = measured.families
  const all = stack.join(' ').toLowerCase()
  const fallback: Fallback = /mono|consolas|courier|menlo/.test(all)
    ? 'monospace'
    : stack.some((name) => /^(serif|ui-serif|georgia|times.*)$/i.test(name))
      ? 'serif'
      : 'sans-serif'
  const named = stack
    // Build tools wrap a font's own name: "__Inter_d65c78" is Inter.
    .map((name) =>
      name
        .replace(/^_+/, '')
        .replace(/_[0-9a-f]{6}$/i, '')
        .replace(/_/g, ' ')
        .trim()
    )
    .find((name) => LookFamily.safeParse(name).success || SYSTEM_FONT.test(name))
  if (!named || SYSTEM_FONT.test(named) || GENERIC_FONT.test(named)) {
    return { family: 'System', fallback }
  }
  return { family: named, fallback }
}

const round = (value: number): number => Math.round(value * 100) / 100
const usable = (style: MeasuredText): boolean => style.size >= 8 && style.size <= 200

function buildType(page: PageMeasurements): LookTokens['type'] {
  const styles = page.type.filter(usable)
  const roles: LookTokens['type'] = []
  const add = (id: string, name: string, style: MeasuredText | undefined): void => {
    if (!style) {
      return
    }
    roles.push({
      id,
      name,
      ...readableFamily(style),
      size: round(style.size),
      weight: style.weight,
      lineHeight: round(Math.min(3, Math.max(0.8, style.lineHeight || 1.4))),
      spacing: style.spacing
    })
  }
  const body = styles
    .filter(({ size, heading }) => heading === 0 && size >= 12 && size <= 22)
    .toSorted((a, b) => b.letters - a.letters)[0]
  const bodySize = body?.size ?? 16
  const bigger = styles
    .filter(({ size, heading }) => size > bodySize * 1.1 && (heading > 0 || size >= bodySize * 1.4))
    .toSorted((a, b) => b.size - a.size)
  const title = bigger[0]
  const heading = bigger
    .filter((style) => style !== title && style.size < (title?.size ?? 0) * 0.92)
    .toSorted((a, b) => b.uses - a.uses)[0]
  add('title', 'Title', title)
  add('heading', 'Heading', heading)
  add('body', 'Body', body ?? { families: [], size: 16, weight: 400, lineHeight: 1.5, spacing: 0 })
  const label = page.buttons.find(({ type }) => usable(type))?.type
  const sameAsLabel = (style: MeasuredText): boolean =>
    style.size === label?.size && style.weight === label.weight
  const small = styles
    .filter((style) => style.size < bodySize && !sameAsLabel(style))
    .toSorted((a, b) => b.letters - a.letters)[0]
  add('small', 'Small', small)
  add('label', 'Button', label ?? body)
  add(
    'code',
    'Code',
    styles.find((style) => readableFamily(style).fallback === 'monospace' && style !== body)
  )
  return roles
}

/** The most used sizes, always keeping the ones a rebuilt piece needs. */
function buildSizes(
  prefix: string,
  counts: PageMeasurements['spacing'],
  needed: readonly number[],
  amount: number
): LookTokens['spacing'] {
  const chosen = new Set(needed.map((value) => Math.round(value)).filter((value) => value > 0))
  for (const { value } of counts) {
    if (chosen.size >= amount) {
      break
    }
    chosen.add(Math.round(value))
  }
  return [...chosen]
    .toSorted((a, b) => a - b)
    .map((value, at) => ({ id: `${prefix}-${at + 1}`, value }))
}

const nearestSize = (sizes: LookTokens['spacing'], value: number): string | null =>
  sizes.toSorted((a, b) => Math.abs(a.value - value) - Math.abs(b.value - value))[0]?.id ?? null

/** Real controls often set a height and no padding; the board needs the space either way. */
function roomIn(piece: MeasuredPiece): { padX: number; padY: number } {
  const line = piece.type.size * Math.min(3, Math.max(0.8, piece.type.lineHeight || 1.2))
  return {
    padX: Math.min(48, piece.padX >= 4 ? piece.padX : 14),
    padY: Math.min(28, Math.max(4, piece.padY, (Math.min(piece.height, 72) - line) / 2))
  }
}

const shadowKey = (layers: MeasuredPiece['shadow']): string => JSON.stringify(layers)

const SHADOW_NAMES = ['Soft', 'Raised', 'High', 'Highest'] as const

/** Our own tokens and pieces from what a page measured; nothing the page wrote or drew comes along. */
export function lookFromPage(page: PageMeasurements): LookTokens {
  const { palette, accent } = buildPalette(page)
  const main =
    page.buttons.find(({ fill }) => fill === accent) ??
    page.buttons.find(({ fill }) => fill !== null)
  const quiet = page.buttons.find(
    (button) => button !== main && (button.fill === null || distance(button.fill, accent) > 24)
  )
  const field = page.fields[0]
  const card = page.cards.find(({ fill }) => fill === null || !isVivid(fill)) ?? page.cards[0]
  const measured = [main, quiet, field].filter((piece) => piece !== undefined)

  const rooms = measured.map(roomIn)
  const cardRoom = card ? Math.min(48, Math.max(card.padX, 8)) : 20
  const spacing = buildSizes(
    'space',
    page.spacing,
    [
      ...(rooms.length > 0 ? rooms : [{ padX: 14, padY: 8 }]).flatMap(({ padX, padY }) => [
        padX,
        padY
      ]),
      cardRoom
    ],
    8
  )
  const allPieces = card ? [...measured, card] : measured
  const corners = buildSizes(
    'corner',
    page.corners,
    allPieces.map(({ corner }) => Math.min(corner, PILL_CORNER)),
    5
  )

  const drawn = new Map<string, MeasuredPiece['shadow']>()
  for (const { shadow } of allPieces) {
    if (shadow.length > 0 && shadow.length <= 6) {
      drawn.set(shadowKey(shadow), shadow)
    }
  }
  for (const { layers } of page.shadows) {
    if (drawn.size < SHADOW_NAMES.length) {
      drawn.set(shadowKey(layers), layers)
    }
  }
  const reach = (layers: MeasuredPiece['shadow']): number =>
    Math.max(...layers.map(({ blur, y }) => blur + Math.abs(y)))
  const shadows = [...drawn.values()]
    .toSorted((a, b) => reach(a) - reach(b))
    .map((layers, at) => ({ id: `shadow-${at + 1}`, name: SHADOW_NAMES[at] ?? 'High', layers }))

  const has = (id: string): boolean => palette.colors.some((color) => color.id === id)
  const lineColor = has('line') ? 'line' : has('muted') ? 'muted' : 'text'
  const surfaceColor = has('surface') ? 'surface' : 'page'
  const someCorner = corners[0]?.id ?? null

  const rebuild = (piece: MeasuredPiece | undefined, plain: LookPiece, type: string): LookPiece => {
    if (!piece) {
      return { ...plain, type }
    }
    const room = roomIn(piece)
    return {
      fill: piece.fill && palette.idFor(piece.fill, piece.uses),
      text: palette.idFor(piece.text),
      border: piece.border && palette.idFor(piece.border),
      borderWidth: piece.border ? Math.max(1, piece.borderWidth) : 0,
      corner: piece.corner >= 1 ? nearestSize(corners, piece.corner) : null,
      shadow:
        shadows.find(({ layers }) => shadowKey(layers) === shadowKey(piece.shadow))?.id ?? null,
      type,
      padX: nearestSize(spacing, room.padX) ?? 'space-1',
      padY: nearestSize(spacing, room.padY) ?? 'space-1'
    }
  }
  const plain: LookPiece = {
    fill: 'accent',
    text: 'onAccent',
    border: null,
    borderWidth: 0,
    corner: someCorner,
    shadow: null,
    type: 'label',
    padX: nearestSize(spacing, 14) ?? 'space-1',
    padY: nearestSize(spacing, 8) ?? 'space-1'
  }
  const outlined = { ...plain, fill: null, text: 'text', border: lineColor, borderWidth: 1 }
  const cardSpace = nearestSize(spacing, cardRoom) ?? 'space-1'
  const button = rebuild(main, plain, 'label')
  const pieces = {
    // White text on the accent is its own role even when the page is white too.
    button: button.fill === 'accent' ? { ...button, text: 'onAccent' } : button,
    quietButton: rebuild(quiet, outlined, 'label'),
    field: rebuild(field, { ...outlined, fill: surfaceColor }, 'body'),
    card: {
      ...rebuild(card, { ...outlined, fill: surfaceColor }, 'body'),
      padX: cardSpace,
      padY: cardSpace
    }
  }
  for (const { value, uses, text } of page.colors) {
    if (palette.colors.length >= 12) {
      break
    }
    if (uses >= 3 && (isVivid(value) || text > 0) && !palette.nearest(value, 24)) {
      palette.idFor(value, uses)
    }
  }
  return { colors: palette.colors, type: buildType(page), spacing, corners, shadows, pieces }
}
