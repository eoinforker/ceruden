import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { LookColorValue, LookShadowLayer, type LookFile } from './look-file'

/** More than any real page measures to; a longer reply is not one of ours. */
export const MAX_MEASUREMENTS_LENGTH = 200_000

const Amount = lazyZodSchema(() => z.number().min(0).max(1e12))
const Small = lazyZodSchema(() => z.number().min(-10_000).max(10_000))

const MeasuredType = lazyZodSchema(() =>
  z.object({
    families: z.array(z.string().max(80)).max(12),
    size: Small,
    weight: Small,
    lineHeight: Small,
    spacing: Small
  })
)
const TextStyle = lazyZodSchema(() =>
  MeasuredType.extend({ letters: Amount, uses: Amount, heading: Amount })
)
const Color = lazyZodSchema(() =>
  z.object({
    value: LookColorValue,
    uses: Amount,
    area: Amount,
    text: Amount,
    border: Amount,
    action: Amount
  })
)
const Count = lazyZodSchema(() => z.object({ value: Amount, uses: Amount }))
const Shadow = lazyZodSchema(() =>
  z.object({ layers: z.array(LookShadowLayer).min(1).max(6), uses: Amount })
)
const Piece = lazyZodSchema(() =>
  z.object({
    fill: LookColorValue.nullable(),
    text: LookColorValue,
    border: LookColorValue.nullable(),
    borderWidth: Amount,
    corner: Amount,
    shadow: z.array(LookShadowLayer).max(8),
    type: MeasuredType,
    padX: Amount,
    padY: Amount,
    height: Amount,
    uses: Amount
  })
)

/** One bad entry drops out; the rest of the page still reads. */
const good = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(z.unknown())
    .max(200)
    .transform((values) =>
      values
        .flatMap((value) => {
          const parsed = item.safeParse(value)
          return parsed.success ? [parsed.data] : []
        })
        .slice(0, max)
    )

const PageMeasurements = lazyZodSchema(() =>
  z.object({
    page: LookColorValue,
    colors: good(Color, 60),
    type: good(TextStyle, 40),
    spacing: good(Count, 40),
    corners: good(Count, 20),
    shadows: good(Shadow, 10),
    buttons: good(Piece, 12),
    fields: good(Piece, 4),
    cards: good(Piece, 6)
  })
)

export type PageMeasurements = z.infer<typeof PageMeasurements>
export type MeasuredPiece = z.infer<typeof Piece>
export type MeasuredText = z.infer<typeof MeasuredType>
export type LookTokens = Omit<LookFile['versions'][number], 'id' | 'savedAt' | 'by' | 'note'>

/** What a page answered, trusted only as far as numbers, hex colors and plain font names. */
export function parsePageMeasurements(value: unknown): PageMeasurements | null {
  let json = value
  if (typeof value === 'string') {
    if (value.length > MAX_MEASUREMENTS_LENGTH) {
      return null
    }
    try {
      json = JSON.parse(value)
    } catch {
      return null
    }
  }
  const parsed = PageMeasurements.safeParse(json)
  return parsed.success ? parsed.data : null
}
