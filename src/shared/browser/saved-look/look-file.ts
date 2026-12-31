import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'

export const PILL_CORNER = 999

const between = (min: number, max: number, places = 2) =>
  z.number().transform((value) => {
    const scale = 10 ** places
    return Math.round(Math.min(max, Math.max(min, value)) * scale) / scale
  })

export const LookColorValue = lazyZodSchema(() =>
  z
    .string()
    .regex(/^#[0-9a-f]{6}$/i, 'Use a six digit hex color such as #2563eb')
    .toLowerCase()
)
export const LookFamily = lazyZodSchema(() =>
  z.string().regex(/^[\p{L}\p{N}][\p{L}\p{N} ._-]{0,59}$/u, 'Use one plain font name')
)
const Id = lazyZodSchema(() =>
  z.string().regex(/^[a-z0-9][a-zA-Z0-9-]{0,39}$/, 'Use a short id such as "accent"')
)
const Name = lazyZodSchema(() => z.string().trim().min(1).max(40))
export const LookFallback = lazyZodSchema(() => z.enum(['sans-serif', 'serif', 'monospace']))

export const LookShadowLayer = lazyZodSchema(() =>
  z.object({
    x: between(-200, 200),
    y: between(-200, 200),
    blur: between(0, 300),
    spread: between(-200, 200),
    color: LookColorValue,
    opacity: between(0, 1)
  })
)

const Color = lazyZodSchema(() =>
  z.object({
    id: Id,
    name: Name,
    value: LookColorValue,
    uses: between(0, 100_000, 0).optional()
  })
)

const TypeStyle = lazyZodSchema(() =>
  z.object({
    id: Id,
    name: Name,
    family: LookFamily,
    fallback: LookFallback,
    size: between(6, 200),
    weight: between(1, 1000, 0),
    lineHeight: between(0.7, 4),
    spacing: between(-0.2, 1, 3)
  })
)

const Size = lazyZodSchema(() => z.object({ id: Id, value: between(0, PILL_CORNER) }))
const Shadow = lazyZodSchema(() =>
  z.object({ id: Id, name: Name, layers: z.array(LookShadowLayer).min(1).max(6) })
)

const Piece = lazyZodSchema(() =>
  z.object({
    fill: Id.nullable(),
    text: Id,
    border: Id.nullable(),
    borderWidth: between(0, 12),
    corner: Id.nullable(),
    shadow: Id.nullable(),
    type: Id,
    padX: Id,
    padY: Id
  })
)

export const LOOK_PIECES = ['button', 'quietButton', 'field', 'card'] as const
export type LookPieceId = (typeof LOOK_PIECES)[number]

const uniqueIds = (items: readonly { id: string }[]): boolean =>
  new Set(items.map(({ id }) => id)).size === items.length
const listOf = <T extends z.ZodType<{ id: string }>>(item: T, min: number, max: number) =>
  z.array(item).min(min).max(max).refine(uniqueIds, 'Each id can be used once')

const LookVersion = lazyZodSchema(() =>
  z.object({
    id: Id,
    by: z.enum(['page', 'you', 'agent']),
    savedAt: z.string().max(40),
    note: z.string().trim().max(300).optional(),
    colors: listOf(Color, 1, 24),
    type: listOf(TypeStyle, 1, 12),
    spacing: listOf(Size, 1, 16),
    corners: listOf(Size, 0, 12),
    shadows: listOf(Shadow, 0, 8),
    pieces: z.object({ button: Piece, quietButton: Piece, field: Piece, card: Piece })
  })
)

const LookFile = lazyZodSchema(() =>
  z.object({
    format: z.literal('ceruden-look'),
    name: Name,
    from: z.string().max(400),
    versions: listOf(LookVersion, 1, 200)
  })
)

export type LookFile = z.infer<typeof LookFile>
export type LookVersion = z.infer<typeof LookVersion>
export type LookColor = z.infer<typeof Color>
export type LookTypeStyle = z.infer<typeof TypeStyle>
export type LookSize = z.infer<typeof Size>
export type LookShadow = z.infer<typeof Shadow>
export type LookPiece = z.infer<typeof Piece>

export type LookFileResult = { ok: true; look: LookFile } | { ok: false; problem: string }

/** A look as it is on disk; anything outside the format is refused with the place it went wrong. */
export function parseLookFile(text: string): LookFileResult {
  let json: unknown
  try {
    json = JSON.parse(text)
  } catch (error) {
    return { ok: false, problem: error instanceof Error ? error.message : String(error) }
  }
  const parsed = LookFile.safeParse(json)
  if (parsed.success) {
    return { ok: true, look: parsed.data }
  }
  const issue = parsed.error.issues[0]
  const place = issue?.path.join('.')
  return { ok: false, problem: [place, issue?.message].filter(Boolean).join(': ') }
}

/** Readable by hand: one token per line, so a change to a color is a one line diff. */
export function formatLookFile(look: LookFile): string {
  const text = JSON.stringify(look, null, 2)
  return `${text.replace(/\{[^{}[\]]*\}/g, (token) => {
    const oneLine = token.replace(/\s*\n\s*/g, ' ')
    return oneLine.length <= 180 ? oneLine : token
  })}\n`
}

/** The newest version is always the look; adding one is the only way it changes hands. */
export function addLookVersion(
  look: LookFile,
  version: Omit<LookVersion, 'id' | 'savedAt'>,
  now: Date
): LookFile {
  const used = new Set(look.versions.map(({ id }) => id))
  let next = look.versions.length + 1
  while (used.has(`v${next}`)) {
    next += 1
  }
  return {
    ...look,
    versions: [...look.versions, { ...version, id: `v${next}`, savedAt: now.toISOString() }]
  }
}

/** Your edits stay in one version of your own, so what the page or an agent made is never lost. */
export function editLook(
  look: LookFile,
  shown: LookVersion,
  change: Partial<LookVersion>,
  now: Date
): LookFile {
  const latest = look.versions.at(-1)
  if (latest?.id === shown.id && latest.by === 'you') {
    const versions = [...look.versions.slice(0, -1), { ...latest, ...change }]
    return { ...look, versions }
  }
  const { note: _note, ...tokens } = shown
  return addLookVersion(look, { ...tokens, ...change, by: 'you' }, now)
}
