import type { WebContents } from 'electron'
import {
  CAPTURE_DELAY_MAX_MS,
  CAPTURE_DELAY_MIN_MS,
  type BrowserCaptureHygieneOptions
} from '../../../../shared/rpc-contract/browser/browser-observation-params'
import type { CdpCommandSender } from '../debugger/cdp-command-sender'
import { sendGuestCdpCommand } from '../debugger/guest-cdp-command'
import { withTimeout } from './cdp-command-timeout'

export const DEFAULT_FONT_WAIT_TIMEOUT_MS = 2_500
const FONT_EVAL_OVERHEAD_MS = 500
const ANIMATION_SETTLE_TIMEOUT_MS = 1_500
const PAINT_FLUSH_TIMEOUT_MS = 50

export function hasCaptureHygieneOptions(
  options: BrowserCaptureHygieneOptions | undefined
): boolean {
  if (!options) {
    return false
  }
  return (
    options.waitForFonts === true ||
    options.finishAnimations === true ||
    (options.delayMs !== undefined && options.delayMs > 0)
  )
}

export function extractCaptureHygieneOptions(
  params: Record<string, unknown> | undefined
): BrowserCaptureHygieneOptions {
  if (!params) {
    return {}
  }
  let delayMs: number | undefined
  if (params.delayMs !== undefined) {
    if (
      typeof params.delayMs !== 'number' ||
      !Number.isFinite(params.delayMs) ||
      params.delayMs < CAPTURE_DELAY_MIN_MS ||
      params.delayMs > CAPTURE_DELAY_MAX_MS
    ) {
      throw new RangeError(
        `delayMs must be a number between ${CAPTURE_DELAY_MIN_MS} and ${CAPTURE_DELAY_MAX_MS}`
      )
    }
    delayMs = Math.round(params.delayMs)
  }
  return {
    ...(params.waitForFonts === true ? { waitForFonts: true } : {}),
    ...(params.finishAnimations === true ? { finishAnimations: true } : {}),
    ...(delayMs !== undefined ? { delayMs } : {})
  }
}

export function pickCdpScreenshotParams(
  params: Record<string, unknown> | undefined
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const key of ['format', 'quality', 'clip'] as const) {
    if (params?.[key]) {
      out[key] = params[key]
    }
  }
  for (const key of ['captureBeyondViewport', 'fromSurface'] as const) {
    if (params?.[key] != null) {
      out[key] = params[key]
    }
  }
  return out
}

export function buildWaitForFontsExpression(timeoutMs: number): string {
  const bounded = Math.max(0, Math.round(timeoutMs))
  return `(() => {
    const fonts = document.fonts;
    if (!fonts || !fonts.ready) return true;
    if (fonts.status === 'loaded') return true;
    return Promise.race([
      fonts.ready.then(() => true, () => false),
      new Promise((resolve) => setTimeout(() => resolve(false), ${bounded}))
    ]);
  })()`
}

export function buildFinishAnimationsExpression(): string {
  return `(() => {
    if (typeof document.getAnimations !== 'function') return { finished: 0, paused: 0 };
    let finished = 0;
    let paused = 0;
    for (const animation of document.getAnimations({ subtree: true })) {
      if (animation.playState === 'finished' || animation.playState === 'idle') continue;
      const timing = animation.effect && typeof animation.effect.getComputedTiming === 'function'
        ? animation.effect.getComputedTiming()
        : null;
      const isFiniteRun =
        timing !== null &&
        typeof timing.iterations === 'number' &&
        Number.isFinite(timing.iterations) &&
        typeof timing.endTime === 'number' &&
        Number.isFinite(timing.endTime);
      try {
        if (isFiniteRun) {
          animation.finish();
          finished += 1;
        } else {
          animation.pause();
          paused += 1;
        }
      } catch {
        try {
          animation.pause();
          paused += 1;
        } catch {
          // Ignore detached or zero-rate animations whose state cannot transition.
        }
      }
    }
    return { finished, paused };
  })()`
}

function sleep(ms: number, isAborted?: () => boolean): Promise<void> {
  if (ms <= 0 || isAborted?.()) {
    return Promise.resolve()
  }
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

async function flushPaintFrame(sendCdp: CdpCommandSender): Promise<void> {
  const expr = `new Promise((resolve) => {
    const done = setTimeout(resolve, ${PAINT_FLUSH_TIMEOUT_MS});
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => { clearTimeout(done); resolve(); });
    }
  })`
  await withTimeout(
    sendCdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }),
    PAINT_FLUSH_TIMEOUT_MS + 150,
    'Paint flush timed out'
  ).catch(() => undefined)
}

export async function settlePageWithCdp(
  sendCdp: CdpCommandSender,
  options: BrowserCaptureHygieneOptions | undefined,
  control: { isAborted?: () => boolean; fontTimeoutMs?: number } = {}
): Promise<void> {
  if (!hasCaptureHygieneOptions(options) || control.isAborted?.()) {
    return
  }
  const fontTimeoutMs = control.fontTimeoutMs ?? DEFAULT_FONT_WAIT_TIMEOUT_MS
  let settledDom = false
  if (options?.waitForFonts) {
    await withTimeout(
      sendCdp('Runtime.evaluate', {
        expression: buildWaitForFontsExpression(fontTimeoutMs),
        awaitPromise: true,
        returnByValue: true
      }),
      fontTimeoutMs + FONT_EVAL_OVERHEAD_MS,
      'Font readiness wait timed out'
    ).catch(() => undefined)
    settledDom = true
  }
  if (control.isAborted?.()) {
    return
  }
  if (options?.finishAnimations) {
    await withTimeout(
      sendCdp('Runtime.evaluate', {
        expression: buildFinishAnimationsExpression(),
        awaitPromise: false,
        returnByValue: true
      }),
      ANIMATION_SETTLE_TIMEOUT_MS,
      'Animation settle timed out'
    ).catch(() => undefined)
    settledDom = true
  }
  if (settledDom && !control.isAborted?.()) {
    await flushPaintFrame(sendCdp)
  }
  if (options?.delayMs && options.delayMs > 0 && !control.isAborted?.()) {
    await sleep(options.delayMs, control.isAborted)
  }
}

export function settleWebContentsForCapture(
  webContents: WebContents,
  options: BrowserCaptureHygieneOptions | undefined,
  fontTimeoutMs = DEFAULT_FONT_WAIT_TIMEOUT_MS
): Promise<void> {
  return settlePageWithCdp(
    (method, params) => sendGuestCdpCommand(webContents, method, params),
    options,
    {
      fontTimeoutMs,
      isAborted: () => webContents.isDestroyed() || !webContents.debugger.isAttached()
    }
  )
}
