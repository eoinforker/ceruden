import {
  CAPTURE_DELAY_MAX_MS,
  CAPTURE_DELAY_MIN_MS,
  INSPECT_MAX_NODES_LIMIT,
  INSPECT_MAX_SELECTORS,
  type BrowserCaptureHygieneOptions,
  type BrowserSnapshotOptions
} from '../../shared/rpc-contract/browser/browser-observation-params'
import type {
  BrowserBackResult,
  BrowserEvalResult,
  BrowserFramesResult,
  BrowserGotoResult,
  BrowserInspectResult,
  BrowserPdfResult,
  BrowserReloadResult,
  BrowserScreenshotResult,
  BrowserScrollResult,
  BrowserSnapshotResult,
  BrowserWaitResult
} from '../../shared/browser/runtime/runtime-browser-contracts'
import type { CommandHandler } from '../dispatch/dispatch'
import {
  formatInspect,
  formatScreenshot,
  formatSnapshot,
  saveBrowserPdf,
  saveBrowserScreenshot
} from './browser-format'
import { formatFrames, saveBrowserFrames } from './browser-frames-format'
import { printResult } from '../output/command-result-output'
import {
  getOptionalImageFormatFlag,
  getOptionalNumberFlag,
  getOptionalPositiveIntegerFlag,
  getPresentNonBlankRepeatedStringFlag,
  getPresentStringFlag,
  getRequiredStringFlag
} from '../arguments/flags'
import { RuntimeClientError } from '../runtime/connection/types'
import { getBrowserCommandTarget } from './browser-command-target'
import { browserWaitRequestTimeoutMs } from '../../shared/browser/automation/browser-wait-timeout'

function getCaptureHygieneFlags(
  flags: Map<string, string | boolean>
): BrowserCaptureHygieneOptions {
  const delayMs = getOptionalNumberFlag(flags, 'delay-ms')
  if (
    delayMs !== undefined &&
    (!Number.isFinite(delayMs) || delayMs < CAPTURE_DELAY_MIN_MS || delayMs > CAPTURE_DELAY_MAX_MS)
  ) {
    throw new RuntimeClientError(
      'invalid_argument',
      `--delay-ms must be between ${CAPTURE_DELAY_MIN_MS} and ${CAPTURE_DELAY_MAX_MS}`
    )
  }
  return {
    ...(flags.has('wait-for-fonts') ? { waitForFonts: true } : {}),
    ...(flags.has('finish-animations') ? { finishAnimations: true } : {}),
    ...(delayMs !== undefined ? { delayMs } : {})
  }
}

function captureTimeoutMs(
  baseMs: number,
  hygiene: BrowserCaptureHygieneOptions
): number | undefined {
  const extra = (hygiene.delayMs ?? 0) + (hygiene.waitForFonts ? 3_500 : 0)
  return extra > 0 ? baseMs + extra : undefined
}

export const BROWSER_NAV_HANDLERS: Record<string, CommandHandler> = {
  snapshot: async ({ flags, client, cwd, json }) => {
    const options: BrowserSnapshotOptions = {
      interactive: flags.has('interactive') || undefined,
      compact: flags.has('compact') || undefined,
      depth: getOptionalPositiveIntegerFlag(flags, 'depth'),
      selector: getPresentStringFlag(flags, 'selector'),
      urls: flags.has('urls') || undefined,
      delta: flags.has('delta') || undefined,
      full: flags.has('full') || undefined
    }
    const target = await getBrowserCommandTarget(flags, cwd, client)
    const result = await client.call<BrowserSnapshotResult>('browser.snapshot', {
      ...options,
      ...target
    })
    printResult(result, json, formatSnapshot)
  },
  screenshot: async ({ flags, client, cwd, json }) => {
    const format = getOptionalImageFormatFlag(flags, 'format')
    const hygiene = getCaptureHygieneFlags(flags)
    const target = await getBrowserCommandTarget(flags, cwd, client)
    const timeoutMs = captureTimeoutMs(15_000, hygiene)
    const result = await client.call<BrowserScreenshotResult>(
      'browser.screenshot',
      {
        format,
        ifChanged: flags.has('if-changed') || undefined,
        annotate: flags.has('annotate') || undefined,
        ...hygiene,
        ...target
      },
      timeoutMs ? { timeoutMs } : undefined
    )
    printResult(saveBrowserScreenshot(result), json, formatScreenshot)
  },
  inspect: async ({ flags, client, cwd, json }) => {
    const selectors = getPresentNonBlankRepeatedStringFlag(flags, 'selector')
    if (selectors.length > INSPECT_MAX_SELECTORS) {
      throw new RuntimeClientError(
        'invalid_argument',
        `At most ${INSPECT_MAX_SELECTORS} --selector flags are allowed`
      )
    }
    const maxNodes = getOptionalPositiveIntegerFlag(flags, 'max-nodes')
    if (maxNodes !== undefined && maxNodes > INSPECT_MAX_NODES_LIMIT) {
      throw new RuntimeClientError(
        'invalid_argument',
        `--max-nodes must be between 1 and ${INSPECT_MAX_NODES_LIMIT}`
      )
    }
    const target = await getBrowserCommandTarget(flags, cwd, client)
    const result = await client.call<BrowserInspectResult>('browser.inspect', {
      ...(selectors.length > 0 ? { selectors } : {}),
      ...(maxNodes !== undefined ? { maxNodes } : {}),
      ...target
    })
    printResult(result, json, formatInspect)
    if (flags.has('fail-on-problems') && result.result.problems.length > 0) {
      process.exitCode = 1
    }
  },
  frames: async ({ flags, client, cwd, json }) => {
    const target = await getBrowserCommandTarget(flags, cwd, client)
    const result = await client.call<BrowserFramesResult>(
      'browser.frames',
      {
        selector: getPresentStringFlag(flags, 'selector'),
        click: getPresentStringFlag(flags, 'click'),
        hover: getPresentStringFlag(flags, 'hover'),
        reload: flags.has('reload') || undefined,
        count: getOptionalPositiveIntegerFlag(flags, 'count'),
        durationMs: getOptionalPositiveIntegerFlag(flags, 'duration-ms'),
        ...target
      },
      { timeoutMs: 90_000 }
    )
    printResult(saveBrowserFrames(result), json, formatFrames)
  },
  goto: async ({ flags, client, cwd, json }) => {
    const url = getRequiredStringFlag(flags, 'url')
    const target = await getBrowserCommandTarget(flags, cwd, client)
    // Why: navigation waits for network idle which can exceed the default 15s RPC timeout
    const result = await client.call<BrowserGotoResult>(
      'browser.goto',
      { url, ...target },
      { timeoutMs: 60_000 }
    )
    printResult(result, json, (v) => `Navigated to ${v.url} — ${v.title}`)
  },
  back: async ({ flags, client, cwd, json }) => {
    const target = await getBrowserCommandTarget(flags, cwd, client)
    const result = await client.call<BrowserBackResult>('browser.back', target)
    printResult(result, json, (v) => `Back to ${v.url} — ${v.title}`)
  },
  reload: async ({ flags, client, cwd, json }) => {
    const target = await getBrowserCommandTarget(flags, cwd, client)
    const result = await client.call<BrowserReloadResult>('browser.reload', target, {
      timeoutMs: 60_000
    })
    printResult(result, json, (v) => `Reloaded ${v.url} — ${v.title}`)
  },
  forward: async ({ flags, client, cwd, json }) => {
    const target = await getBrowserCommandTarget(flags, cwd, client)
    const result = await client.call<unknown>('browser.forward', target)
    printResult(result, json, (v) => {
      const url = (v as { url?: string } | null | undefined)?.url
      return url ? `Navigated forward to ${url}` : 'Navigated forward'
    })
  },
  eval: async ({ flags, client, cwd, json }) => {
    const expression = getRequiredStringFlag(flags, 'expression')
    const target = await getBrowserCommandTarget(flags, cwd, client)
    const result = await client.call<BrowserEvalResult>('browser.eval', { expression, ...target })
    printResult(result, json, (v) => v.result)
  },
  scroll: async ({ flags, client, cwd, json }) => {
    const direction = getRequiredStringFlag(flags, 'direction')
    if (direction !== 'up' && direction !== 'down') {
      throw new RuntimeClientError('invalid_argument', '--direction must be "up" or "down"')
    }
    const amount = getOptionalPositiveIntegerFlag(flags, 'amount')
    const target = await getBrowserCommandTarget(flags, cwd, client)
    const result = await client.call<BrowserScrollResult>('browser.scroll', {
      direction,
      amount,
      ...target
    })
    printResult(result, json, (v) => `Scrolled ${v.scrolled}`)
  },
  wait: async ({ flags, client, cwd, json }) => {
    const selector = getPresentStringFlag(flags, 'selector')
    const timeout = getOptionalPositiveIntegerFlag(flags, 'timeout')
    const text = getPresentStringFlag(flags, 'text')
    const url = getPresentStringFlag(flags, 'url')
    const load = getPresentStringFlag(flags, 'load')
    const fn = getPresentStringFlag(flags, 'fn')
    const state = getPresentStringFlag(flags, 'state')
    const target = await getBrowserCommandTarget(flags, cwd, client)
    const result = await client.call<BrowserWaitResult>(
      'browser.wait',
      {
        selector,
        timeout,
        text,
        url,
        load,
        fn,
        state,
        ...target
      },
      { timeoutMs: browserWaitRequestTimeoutMs(timeout) }
    )
    printResult(result, json, (v) => JSON.stringify(v, null, 2))
  },
  pdf: async ({ flags, client, cwd, json }) => {
    const target = await getBrowserCommandTarget(flags, cwd, client)
    const result = await client.call<BrowserPdfResult>('browser.pdf', target)
    printResult(saveBrowserPdf(result), json, (v) => `PDF saved to ${v.path}`)
  },
  'full-screenshot': async ({ flags, client, cwd, json }) => {
    const format = getOptionalImageFormatFlag(flags, 'format') ?? 'png'
    const hygiene = getCaptureHygieneFlags(flags)
    const target = await getBrowserCommandTarget(flags, cwd, client)
    const timeoutMs = captureTimeoutMs(60_000, hygiene)
    const result = await client.call<BrowserScreenshotResult>(
      'browser.fullScreenshot',
      {
        format,
        ...hygiene,
        ...target
      },
      timeoutMs ? { timeoutMs } : undefined
    )
    printResult(saveBrowserScreenshot(result), json, formatScreenshot)
  }
}
