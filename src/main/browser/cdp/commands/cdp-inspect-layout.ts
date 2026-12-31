import type { WebContents } from 'electron'
import { z } from 'zod'
import { redactKagiSessionToken } from '../../../../shared/browser/navigation/browser-url'
import type { BrowserInspectResult } from '../../../../shared/browser/runtime/runtime-browser-inspect-contracts'
import {
  INSPECT_DEFAULT_MAX_NODES,
  INSPECT_MAX_NODES_LIMIT,
  INSPECT_MAX_PROBLEMS,
  INSPECT_MAX_SELECTORS,
  type BrowserInspectOptions
} from '../../../../shared/rpc-contract/browser/browser-observation-params'
import { lazyZodSchema } from '../../../../shared/schema/lazy-zod-schema'
import { BrowserError } from '../../browser-error'
import type { CdpCommandSender } from '../debugger/cdp-command-sender'
import { sendGuestCdpCommand } from '../debugger/guest-cdp-command'
import { withTimeout } from './cdp-command-timeout'
import { buildInspectLayoutScript } from './cdp-inspect-layout-script'

export const INSPECT_LAYOUT_TIMEOUT_MS = 5_000
const MAX_SCAN_ELEMENTS = 1_200
const MAX_TOKENS_PER_KIND = 24
const MAX_CSS_VARS = 48
const MAX_TEXT_CHARS = 80
const MAX_OVERLAP_CANDIDATES = 120
const MAX_PROBLEMS_HARD_CAP = 100

const RectSchema = lazyZodSchema(() =>
  z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() })
)

const InspectPayloadSchema = lazyZodSchema(() =>
  z.object({
    summary: z.object({
      viewport: z.object({
        width: z.number(),
        height: z.number(),
        scrollX: z.number(),
        scrollY: z.number()
      }),
      scrollSize: z.object({ width: z.number(), height: z.number() }),
      fontFamilies: z.array(z.string()),
      fontSizes: z.array(z.string()),
      textColors: z.array(z.string()),
      backgroundColors: z.array(z.string()),
      borderRadii: z.array(z.string()),
      boxShadows: z.array(z.string()),
      cssVariables: z.record(z.string(), z.string()),
      sampledElements: z.number()
    }),
    nodes: z.array(
      z.object({
        tag: z.string(),
        role: z.string().optional(),
        selector: z.string(),
        text: z.string().optional(),
        rect: RectSchema,
        styles: z.object({
          color: z.string(),
          backgroundColor: z.string(),
          fontFamily: z.string(),
          fontSize: z.string(),
          fontWeight: z.string(),
          display: z.string(),
          position: z.string(),
          overflow: z.string()
        })
      })
    ),
    truncatedNodes: z.boolean(),
    unmatched: z.array(z.string()),
    unmatchedDetails: z.array(
      z.object({
        selector: z.string(),
        reason: z.enum(['no_match', 'invalid_selector'])
      })
    ),
    problems: z.array(
      z.object({
        kind: z.enum(['off-frame', 'clipped', 'overlap']),
        selector: z.string(),
        otherSelector: z.string().optional(),
        detail: z.string(),
        rect: RectSchema,
        candidate: z.literal(true)
      })
    ),
    truncatedProblems: z.boolean()
  })
)

export function normalizeInspectSelectors(options: BrowserInspectOptions | undefined): string[] {
  if (!options) {
    return []
  }
  const seen = new Set<string>()
  const raw = [...(options.selector ? [options.selector] : []), ...(options.selectors ?? [])]
  for (const entry of raw) {
    const trimmed = entry.trim()
    if (trimmed.length > 0 && !seen.has(trimmed)) {
      seen.add(trimmed)
      if (seen.size >= INSPECT_MAX_SELECTORS) {
        break
      }
    }
  }
  return [...seen]
}

export function buildInspectLayoutExpression(config: {
  selectors: string[]
  maxNodes: number
  maxProblems?: number
}): string {
  return buildInspectLayoutScript({
    selectors: config.selectors.slice(0, INSPECT_MAX_SELECTORS),
    maxNodes: Math.max(1, Math.min(INSPECT_MAX_NODES_LIMIT, Math.round(config.maxNodes))),
    maxProblems: Math.max(
      1,
      Math.min(MAX_PROBLEMS_HARD_CAP, Math.round(config.maxProblems ?? INSPECT_MAX_PROBLEMS))
    ),
    maxScan: MAX_SCAN_ELEMENTS,
    maxTokens: MAX_TOKENS_PER_KIND,
    maxCssVars: MAX_CSS_VARS,
    maxText: MAX_TEXT_CHARS,
    maxOverlap: MAX_OVERLAP_CANDIDATES
  })
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

export async function inspectLayoutWithCdp(
  sendCdp: CdpCommandSender,
  originUrl: string,
  options?: BrowserInspectOptions
): Promise<BrowserInspectResult> {
  const selectors = normalizeInspectSelectors(options)
  const maxNodes = options?.maxNodes ?? INSPECT_DEFAULT_MAX_NODES
  const expression = buildInspectLayoutExpression({ selectors, maxNodes })
  const raw = await withTimeout(
    sendCdp('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: false }),
    INSPECT_LAYOUT_TIMEOUT_MS,
    'Layout inspection timed out — the browser page did not respond.'
  )
  if (!isRecord(raw)) {
    throw new BrowserError('browser_error', 'Layout inspection returned an empty CDP response')
  }
  const exceptionDetails = isRecord(raw.exceptionDetails) ? raw.exceptionDetails : undefined
  if (exceptionDetails) {
    const inner = isRecord(exceptionDetails.exception) ? exceptionDetails.exception : undefined
    const msg =
      (typeof inner?.description === 'string' && inner.description) ||
      (typeof exceptionDetails.text === 'string' && exceptionDetails.text) ||
      'Layout inspection evaluation failed'
    throw new BrowserError('browser_eval_error', msg)
  }
  const value = isRecord(raw.result) ? raw.result.value : undefined
  const parsed = InspectPayloadSchema.safeParse(value)
  if (!parsed.success) {
    throw new BrowserError('browser_error', 'Layout inspection returned an unexpected payload')
  }
  return { origin: redactKagiSessionToken(originUrl), ...parsed.data }
}

export function inspectLayout(
  webContents: WebContents,
  options?: BrowserInspectOptions
): Promise<BrowserInspectResult> {
  if (webContents.isDestroyed()) {
    return Promise.reject(new Error('WebContents destroyed'))
  }
  if (!webContents.debugger.isAttached()) {
    return Promise.reject(new Error('Debugger not attached'))
  }
  return inspectLayoutWithCdp(
    (method, params) => sendGuestCdpCommand(webContents, method, params),
    webContents.getURL(),
    options
  )
}
