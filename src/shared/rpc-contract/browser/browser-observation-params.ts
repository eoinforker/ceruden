import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import {
  BrowserTarget,
  OptionalBoolean,
  OptionalPositiveInt,
  OptionalString
} from '../rpc-param-primitives'

export const CAPTURE_DELAY_MIN_MS = 0
export const CAPTURE_DELAY_MAX_MS = 10_000
export const INSPECT_DEFAULT_MAX_NODES = 64
export const INSPECT_MAX_NODES_LIMIT = 200
export const INSPECT_MAX_SELECTORS = 32
export const INSPECT_MAX_PROBLEMS = 30
export const FRAMES_DEFAULT_COUNT = 8
export const FRAMES_MIN_COUNT = 2
export const FRAMES_MAX_COUNT = 16
export const FRAMES_MAX_DURATION_MS = 20_000

export const OptionalCaptureDelayMs = lazyZodSchema(() =>
  z
    .custom<number>(
      (v) =>
        typeof v === 'number' &&
        Number.isFinite(v) &&
        v >= CAPTURE_DELAY_MIN_MS &&
        v <= CAPTURE_DELAY_MAX_MS,
      {
        message: `delayMs must be a number between ${CAPTURE_DELAY_MIN_MS} and ${CAPTURE_DELAY_MAX_MS}`
      }
    )
    .optional()
)

export const Snapshot = BrowserTarget.extend({
  interactive: OptionalBoolean,
  compact: OptionalBoolean,
  depth: OptionalPositiveInt,
  selector: OptionalString,
  urls: OptionalBoolean,
  delta: OptionalBoolean,
  full: OptionalBoolean
})

type BrowserTargetFields = keyof z.infer<typeof BrowserTarget>

export type BrowserSnapshotOptions = Omit<z.infer<typeof Snapshot>, BrowserTargetFields>

export type BrowserCaptureHygieneOptions = {
  waitForFonts?: boolean
  finishAnimations?: boolean
  delayMs?: number
}

export const Screenshot = BrowserTarget.extend({
  format: z
    .unknown()
    .transform((v) => (v === 'png' || v === 'jpeg' ? v : undefined))
    .pipe(z.union([z.enum(['png', 'jpeg']), z.undefined()]))
    .optional(),
  ifChanged: OptionalBoolean,
  annotate: OptionalBoolean,
  waitForFonts: OptionalBoolean,
  finishAnimations: OptionalBoolean,
  delayMs: OptionalCaptureDelayMs
})

export type BrowserScreenshotOptions = Omit<z.infer<typeof Screenshot>, BrowserTargetFields>

export const Inspect = lazyZodSchema(() =>
  BrowserTarget.extend({
    selector: OptionalString,
    selectors: z.array(z.string().min(1)).max(INSPECT_MAX_SELECTORS).optional(),
    maxNodes: z
      .custom<number>(
        (v) =>
          typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= INSPECT_MAX_NODES_LIMIT,
        {
          message: `maxNodes must be an integer between 1 and ${INSPECT_MAX_NODES_LIMIT}`
        }
      )
      .optional()
  })
)

export type BrowserInspectOptions = Omit<z.infer<typeof Inspect>, BrowserTargetFields>

export const Frames = lazyZodSchema(() =>
  BrowserTarget.extend({
    selector: OptionalString,
    click: OptionalString,
    hover: OptionalString,
    reload: OptionalBoolean,
    count: z.number().int().min(FRAMES_MIN_COUNT).max(FRAMES_MAX_COUNT).optional(),
    durationMs: z.number().int().min(1).max(FRAMES_MAX_DURATION_MS).optional()
  }).refine(
    ({ click, hover, reload }) => [click, hover, reload || undefined].filter(Boolean).length <= 1,
    { message: 'Use one of reload, click or hover' }
  )
)

export type BrowserFramesOptions = Omit<z.infer<typeof Frames>, BrowserTargetFields>
