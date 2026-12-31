import { z } from 'zod'
import type { BrowserFramesResult } from '../../../../shared/browser/runtime/runtime-browser-inspect-contracts'
import { redactKagiSessionToken } from '../../../../shared/browser/navigation/browser-url'
import {
  FRAMES_DEFAULT_COUNT,
  FRAMES_MAX_DURATION_MS,
  type BrowserFramesOptions
} from '../../../../shared/rpc-contract/browser/browser-observation-params'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import { BrowserError } from '../../browser-error'
import type { CdpCommandSender } from '../debugger/cdp-command-sender'
import {
  buildElementCenterScript,
  buildElementHoveredScript,
  buildHoldAnimationsScript,
  buildMeasureAnimationsScript,
  buildReleaseAnimationsScript,
  buildSeekAnimationsScript,
  FRAMES_PAGE_KEY
} from './cdp-capture-frames-script'
import { readCaptureViewport, type CaptureRect, type CaptureViewport } from './cdp-capture-scale'
import { withTimeout } from './cdp-command-timeout'
import { stitchScreenshotTilesViaWorker } from './cdp-screenshot-stitch-client'

const STEP_TIMEOUT_MS = 8_000
const LOAD_TIMEOUT_MS = 20_000
const LOAD_POLL_MS = 100
// Long enough for a page to mount and for a staggered entrance to start.
const SETTLE_MS = 800
const SHEET_COLUMNS = 4
const TILE_MAX_WIDTH_PX = 420
const TILE_MAX_HEIGHT_PX = 480
const GUTTER_PX = 6
const REGION_MARGIN_PX = 16
const MAX_LISTED_ANIMATIONS = 24

const Region = lazyZodSchema(() =>
  z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })
)
const Point = lazyZodSchema(() => z.object({ x: z.number(), y: z.number() }))
const Measured = lazyZodSchema(() =>
  z.union([
    z.object({ missing: z.enum(['state', 'selector']) }),
    z.object({
      animations: z.array(
        z.object({
          target: z.string(),
          name: z.string(),
          properties: z.array(z.string()),
          startMs: z.number(),
          durationMs: z.number(),
          easing: z.string(),
          loops: z.boolean()
        })
      ),
      total: z.number(),
      spanMs: z.number(),
      region: Region.nullable()
    })
  ])
)
const Evaluated = lazyZodSchema(() =>
  z.object({
    result: z.object({ value: z.unknown().optional() }),
    exceptionDetails: z
      .object({
        text: z.string(),
        exception: z.object({ description: z.string().optional() }).optional()
      })
      .optional()
  })
)
const PreloadScript = lazyZodSchema(() => z.object({ identifier: z.string() }))

export type CaptureFrame = (params: Record<string, unknown>) => Promise<{ data: string } | null>

const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

async function evaluate(send: CdpCommandSender, expression: string): Promise<unknown> {
  const raw = Evaluated.parse(
    await withTimeout(
      send('Runtime.evaluate', { expression, returnByValue: true }),
      STEP_TIMEOUT_MS,
      'The browser page did not respond.'
    )
  )
  if (raw.exceptionDetails) {
    throw new BrowserError(
      'browser_eval_error',
      raw.exceptionDetails.exception?.description ?? raw.exceptionDetails.text
    )
  }
  return raw.result.value
}

async function reloadHeld(send: CdpCommandSender): Promise<void> {
  await send('Page.enable', {})
  const { identifier } = PreloadScript.parse(
    await send('Page.addScriptToEvaluateOnNewDocument', {
      source: buildHoldAnimationsScript(false)
    })
  )
  try {
    // Page.reload can lose an embedded guest during a process swap.
    await evaluate(send, 'void setTimeout(() => location.reload(), 0)')
    const deadline = Date.now() + LOAD_TIMEOUT_MS
    const loaded = `Boolean(window.${FRAMES_PAGE_KEY}) && document.readyState === 'complete'`
    // The old document can still answer, or refuse, while the new one loads.
    while (!(await evaluate(send, loaded).catch(() => false))) {
      if (Date.now() > deadline) {
        throw new BrowserError('browser_error', 'The page took too long to reload.')
      }
      await pause(LOAD_POLL_MS)
    }
  } finally {
    await send('Page.removeScriptToEvaluateOnNewDocument', { identifier }).catch(() => undefined)
  }
}

async function pointAt(send: CdpCommandSender, selector: string, press: boolean): Promise<void> {
  const point = Point.nullable().parse(await evaluate(send, buildElementCenterScript(selector)))
  if (!point) {
    throw new BrowserError('invalid_argument', `Nothing on the page matches ${selector}`)
  }
  // A pointer left there by the last capture would start no motion.
  if (await evaluate(send, buildElementHoveredScript(selector))) {
    await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: -1, y: -1 })
    await pause(SETTLE_MS)
  }
  await evaluate(send, buildHoldAnimationsScript(false))
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', ...point })
  if (press) {
    const button = { ...point, button: 'left', clickCount: 1 }
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', ...button })
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...button })
  }
}

async function startMotion(send: CdpCommandSender, options: BrowserFramesOptions): Promise<void> {
  if (options.reload) {
    await reloadHeld(send)
  } else if (options.click ?? options.hover) {
    await pointAt(send, options.click ?? options.hover ?? '', options.click !== undefined)
  } else {
    await evaluate(send, buildHoldAnimationsScript(true))
    return
  }
  await pause(SETTLE_MS)
}

/** Rows of four are filled, so a sheet never ends in blank cells. */
export function sheetFrameCount(requested: number): number {
  return requested <= SHEET_COLUMNS
    ? requested
    : Math.ceil(requested / SHEET_COLUMNS) * SHEET_COLUMNS
}

function cropToRegion(viewport: CaptureViewport, region: CaptureRect | null): CaptureRect {
  const view = viewport.viewport
  if (!region) {
    return view
  }
  const left = Math.max(0, region.x - REGION_MARGIN_PX)
  const top = Math.max(0, region.y - REGION_MARGIN_PX)
  const right = Math.min(view.width, region.x + region.width + REGION_MARGIN_PX)
  const bottom = Math.min(view.height, region.y + region.height + REGION_MARGIN_PX)
  if (right - left < 1 || bottom - top < 1) {
    throw new BrowserError(
      'invalid_argument',
      'That element is outside the visible page. Scroll it into view first.'
    )
  }
  return { x: view.x + left, y: view.y + top, width: right - left, height: bottom - top }
}

// Precomputed so the main process never compresses an image.
const GREY_PIXEL_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGNoaGj4DwAFhAKAjM1mJgAAAABJRU5ErkJggg=='

async function buildSheet(tiles: Uint8Array[], width: number, height: number) {
  const columns = Math.min(SHEET_COLUMNS, tiles.length)
  const gutter = Buffer.from(GREY_PIXEL_PNG, 'base64')
  const spans = (count: number, size: number) =>
    Array.from({ length: count * 2 - 1 }, (_, index) => ({
      offset: Math.ceil(index / 2) * size + Math.floor(index / 2) * GUTTER_PX,
      size: index % 2 === 0 ? size : GUTTER_PX
    }))
  const columnSpans = spans(columns, width)
  const rowSpans = spans(tiles.length / columns, height)
  const grid = rowSpans.map((_, row) =>
    columnSpans.map((__, column) =>
      row % 2 === 0 && column % 2 === 0 ? tiles[(row / 2) * columns + column / 2] : gutter
    )
  )
  const sheet = await stitchScreenshotTilesViaWorker(
    { columns: columnSpans, rows: rowSpans },
    grid,
    'png'
  )
  return { ...sheet, columns }
}

/** Steps a page's CSS and Web Animations through time and lays the moments out on one sheet. */
export async function captureFramesWithCdp(
  send: CdpCommandSender,
  capture: CaptureFrame,
  originUrl: () => string,
  options: BrowserFramesOptions
): Promise<BrowserFramesResult> {
  const count = sheetFrameCount(options.count ?? FRAMES_DEFAULT_COUNT)
  try {
    await startMotion(send, options)
    const measured = Measured.parse(
      await evaluate(
        send,
        buildMeasureAnimationsScript({
          selector: options.selector,
          durationMs: options.durationMs,
          steps: count,
          maxAnimations: MAX_LISTED_ANIMATIONS,
          maxDurationMs: FRAMES_MAX_DURATION_MS
        })
      )
    )
    if ('missing' in measured) {
      throw measured.missing === 'selector'
        ? new BrowserError('invalid_argument', `Nothing on the page matches ${options.selector}`)
        : new BrowserError('browser_error', 'The page changed while its motion was being read.')
    }
    const { region, ...motion } = measured
    const origin = redactKagiSessionToken(originUrl())
    if (motion.total === 0 || motion.spanMs <= 0) {
      return { origin, ...motion, spanMs: 0, frames: [] }
    }
    const ratio = await evaluate(send, 'window.devicePixelRatio')
    const viewport = readCaptureViewport(
      await send('Page.getLayoutMetrics', {}),
      typeof ratio === 'number' ? ratio : null,
      null
    )
    if (!viewport) {
      throw new BrowserError('browser_error', 'The page did not report its size.')
    }
    const crop = cropToRegion(viewport, region)
    const fit = Math.min(TILE_MAX_WIDTH_PX / crop.width, TILE_MAX_HEIGHT_PX / crop.height, 2)
    const width = Math.max(1, Math.round(crop.width * fit))
    const height = Math.max(1, Math.round(crop.height * fit))
    const scale = (fit * viewport.scale) / viewport.pixelsPerCssPixel
    const frames: number[] = []
    const tiles: Uint8Array[] = []
    for (let step = 0; step < count; step++) {
      const time = Math.round((motion.spanMs * step) / (count - 1))
      await evaluate(send, buildSeekAnimationsScript(time))
      const frame = await capture({ format: 'png', clip: { ...crop, scale } })
      if (!frame) {
        throw new BrowserError(
          'browser_error',
          'The browser page did not draw a frame. Bring its tab to the front and try again.'
        )
      }
      frames.push(time)
      tiles.push(Buffer.from(frame.data, 'base64'))
    }
    const sheet = await buildSheet(tiles, width, height)
    return {
      origin,
      ...motion,
      frames,
      sheet: {
        data: Buffer.from(sheet.bytes).toString('base64'),
        width: sheet.width,
        height: sheet.height,
        columns: sheet.columns
      }
    }
  } finally {
    await evaluate(send, buildReleaseAnimationsScript()).catch(() => undefined)
  }
}
