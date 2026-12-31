import { Window } from 'happy-dom'
import { describe, expect, it, vi } from 'vitest'
import { FullScreenshot } from '../../../../shared/rpc-contract/browser/browser-interaction-params'
import {
  Inspect,
  Screenshot
} from '../../../../shared/rpc-contract/browser/browser-observation-params'
import {
  buildFinishAnimationsExpression,
  buildWaitForFontsExpression,
  extractCaptureHygieneOptions,
  hasCaptureHygieneOptions,
  settlePageWithCdp
} from './cdp-capture-settle'
import { readCaptureViewport } from './cdp-capture-scale'
import { MAX_FULL_PAGE_TILES, planCaptureTiles } from './cdp-full-page-screenshot'
import {
  buildInspectLayoutExpression,
  inspectLayoutWithCdp,
  normalizeInspectSelectors
} from './cdp-inspect-layout'

function setRect(
  el: object,
  rect: { left: number; top: number; width: number; height: number }
): void {
  const domRect = {
    x: rect.left,
    y: rect.top,
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    toJSON: () => rect
  }
  Object.defineProperty(el, 'getBoundingClientRect', { value: () => domRect, configurable: true })
}

function setScrollBox(
  el: object,
  box: { clientWidth: number; clientHeight: number; scrollWidth: number; scrollHeight: number }
): void {
  for (const [key, value] of Object.entries(box)) {
    Object.defineProperty(el, key, { value, configurable: true })
  }
}

describe('capture hygiene schemas and settling', () => {
  it('validates delayMs within 0..10000 on Screenshot, FullScreenshot, and extractCaptureHygieneOptions', () => {
    expect(
      Screenshot.parse({ waitForFonts: true, finishAnimations: true, delayMs: 0 })
    ).toMatchObject({ waitForFonts: true, finishAnimations: true, delayMs: 0 })
    expect(Screenshot.parse({ delayMs: 10_000 })).toMatchObject({ delayMs: 10_000 })
    expect(FullScreenshot.parse({ format: 'jpeg', waitForFonts: true, delayMs: 250 })).toEqual({
      format: 'jpeg',
      waitForFonts: true,
      delayMs: 250
    })

    for (const bad of [-1, 10_001, Number.NaN, Number.POSITIVE_INFINITY, '100']) {
      expect(Screenshot.safeParse({ delayMs: bad }).success).toBe(false)
      expect(FullScreenshot.safeParse({ delayMs: bad }).success).toBe(false)
      expect(() => extractCaptureHygieneOptions({ delayMs: bad })).toThrow(RangeError)
    }

    expect(extractCaptureHygieneOptions(undefined)).toEqual({})
    expect(hasCaptureHygieneOptions({})).toBe(false)
    expect(hasCaptureHygieneOptions({ delayMs: 0 })).toBe(false)
    expect(hasCaptureHygieneOptions({ delayMs: 1 })).toBe(true)
    expect(extractCaptureHygieneOptions({ delayMs: 12.6, waitForFonts: true })).toEqual({
      waitForFonts: true,
      delayMs: 13
    })
  })

  it('finishes finite animations, pauses infinite ones, and resolves fonts readiness safely', async () => {
    const win = new Window({ url: 'https://example.test/' })
    const finiteFinish = vi.fn()
    const infinitePause = vi.fn()
    const throwingFinish = vi.fn(() => {
      throw new Error('InvalidStateError')
    })
    const throwingPause = vi.fn()
    const alreadyDoneFinish = vi.fn()

    Object.defineProperty(win.document, 'getAnimations', {
      value: () => [
        {
          playState: 'running',
          effect: { getComputedTiming: () => ({ iterations: 1, endTime: 300 }) },
          finish: finiteFinish,
          pause: vi.fn()
        },
        {
          playState: 'running',
          effect: {
            getComputedTiming: () => ({
              iterations: Number.POSITIVE_INFINITY,
              endTime: Number.POSITIVE_INFINITY
            })
          },
          finish: vi.fn(),
          pause: infinitePause
        },
        {
          playState: 'running',
          effect: { getComputedTiming: () => ({ iterations: 1, endTime: 200 }) },
          finish: throwingFinish,
          pause: throwingPause
        },
        {
          playState: 'finished',
          effect: { getComputedTiming: () => ({ iterations: 1, endTime: 200 }) },
          finish: alreadyDoneFinish,
          pause: vi.fn()
        }
      ],
      configurable: true
    })
    Object.defineProperty(win.document, 'fonts', {
      value: { status: 'loading', ready: Promise.resolve() },
      configurable: true
    })

    const animResult = win.eval(buildFinishAnimationsExpression()) as {
      finished: number
      paused: number
    }
    expect(animResult).toEqual({ finished: 1, paused: 2 })
    expect(finiteFinish).toHaveBeenCalledTimes(1)
    expect(infinitePause).toHaveBeenCalledTimes(1)
    expect(throwingFinish).toHaveBeenCalledTimes(1)
    expect(throwingPause).toHaveBeenCalledTimes(1)
    expect(alreadyDoneFinish).not.toHaveBeenCalled()

    const fontReady = await (win.eval(buildWaitForFontsExpression(500)) as Promise<boolean>)
    expect(fontReady).toBe(true)

    const calls: string[] = []
    await settlePageWithCdp(
      async (method, params) => {
        calls.push(
          `${method}:${String(params?.expression).includes('getAnimations') ? 'anim' : String(params?.expression).includes('fonts') ? 'fonts' : 'flush'}`
        )
        return { result: { value: true } }
      },
      { waitForFonts: true, finishAnimations: true, delayMs: 0 }
    )
    expect(calls).toEqual([
      'Runtime.evaluate:fonts',
      'Runtime.evaluate:anim',
      'Runtime.evaluate:flush'
    ])
    await win.close()
  })

  it('reports explicit cropped metadata when pixel, edge, or tile budgets cap planCaptureTiles', () => {
    const normalVp = readCaptureViewport(
      {
        cssContentSize: { width: 1200, height: 1800 },
        cssVisualViewport: { pageX: 0, pageY: 0, clientWidth: 1200, clientHeight: 800, scale: 1 },
        visualViewport: { clientWidth: 1200 }
      },
      1
    )!
    const normalPlan = planCaptureTiles({ x: 0, y: 0, width: 1200, height: 1800 }, normalVp)
    expect(normalPlan.cropped).toBe(false)
    expect(normalPlan.cropInfo).toBeUndefined()

    const pixelVp = readCaptureViewport(
      {
        cssContentSize: { width: 2000, height: 25_000 },
        cssVisualViewport: { pageX: 0, pageY: 0, clientWidth: 1200, clientHeight: 800, scale: 1 },
        visualViewport: { clientWidth: 2400 }
      },
      2
    )!
    const pixelPlan = planCaptureTiles({ x: 0, y: 0, width: 2000, height: 25_000 }, pixelVp)
    expect(pixelPlan.cropped).toBe(true)
    expect(pixelPlan.cropInfo).toMatchObject({
      reason: 'pixel_budget',
      originalWidth: 2000,
      originalHeight: 25_000
    })
    expect(pixelPlan.cropInfo!.outputWidth * pixelPlan.cropInfo!.outputHeight).toBeLessThanOrEqual(
      32 * 1024 * 1024
    )

    const edgeVp = readCaptureViewport(
      {
        cssContentSize: { width: 100, height: 20_000 },
        cssVisualViewport: { pageX: 0, pageY: 0, clientWidth: 1200, clientHeight: 800, scale: 1 },
        visualViewport: { clientWidth: 1200 }
      },
      1
    )!
    const edgePlan = planCaptureTiles({ x: 0, y: 0, width: 100, height: 20_000 }, edgeVp)
    expect(edgePlan.cropped).toBe(true)
    expect(edgePlan.cropInfo?.reason).toBe('edge_budget')

    // Without a drawn surface, viewport-sized tiles cannot be reduced by shrinking, so rows are truncated.
    const noSurfaceVp = readCaptureViewport(
      {
        cssContentSize: { width: 800, height: 10_000 },
        cssVisualViewport: { pageX: 0, pageY: 0, clientWidth: 800, clientHeight: 200, scale: 1 }
      },
      1
    )!
    const tilePlan = planCaptureTiles({ x: 0, y: 0, width: 800, height: 10_000 }, noSurfaceVp)
    expect(tilePlan.cropped).toBe(true)
    expect(tilePlan.columns.length * tilePlan.rows.length).toBeLessThanOrEqual(MAX_FULL_PAGE_TILES)
    expect(tilePlan.cropInfo?.reason).toBe('tile_budget')
    expect(tilePlan.cropInfo!.capturedHeight).toBeLessThan(10_000)
    expect(tilePlan.cropInfo!.note).toContain('Cropped to')
  })
})

describe('cdp-inspect-layout', () => {
  it('normalizes selectors and validates Inspect schema bounds', () => {
    expect(
      normalizeInspectSelectors({ selector: ' .a ', selectors: ['.b', '.a', '   ', '.c'] })
    ).toEqual(['.a', '.b', '.c'])
    expect(Inspect.safeParse({ maxNodes: 0 }).success).toBe(false)
    expect(Inspect.safeParse({ maxNodes: 201 }).success).toBe(false)
    expect(
      Inspect.safeParse({ selectors: Array.from({ length: 33 }, (_, i) => `.c${i}`) }).success
    ).toBe(false)
    expect(Inspect.parse({ selectors: ['.hero'], maxNodes: 20 })).toEqual({
      selectors: ['.hero'],
      maxNodes: 20
    })
  })

  it('collects design tokens, reports unmatched selectors, and flags off-frame, clipped, and overlap candidates', async () => {
    const win = new Window({ url: 'https://example.test/?token=secret', width: 1000, height: 600 })
    const doc = win.document
    doc.documentElement.style.setProperty('--brand', '#123456')
    doc.body.innerHTML = `
      <header id="hdr" style="font-family: Inter; font-size: 18px; color: rgb(10, 10, 10); background-color: rgb(255, 255, 255); border-radius: 8px; box-shadow: 0 2px 4px black;">Header</header>
      <div id="wide" style="font-size: 14px;">Overflowing banner</div>
      <div id="scroller" style="overflow-x: auto;"><div id="in-scroller">Scrollable child</div></div>
      <p id="clipped" style="overflow-x: hidden;">Too long text</p>
      <p id="ellipsis" style="overflow-x: hidden; text-overflow: ellipsis; white-space: nowrap;">Truncated cleanly</p>
      <button id="btn-a">Save</button>
      <button id="btn-b">Cancel</button>
      <div id="hidden" style="display: none;">Hidden</div>
      <svg id="icon"><path id="svg-child" d="M0 0"></path></svg>
    `
    setScrollBox(doc.documentElement, {
      clientWidth: 1000,
      clientHeight: 600,
      scrollWidth: 1300,
      scrollHeight: 900
    })
    setScrollBox(doc.body, {
      clientWidth: 1000,
      clientHeight: 600,
      scrollWidth: 1300,
      scrollHeight: 900
    })
    setRect(doc.querySelector('#hdr')!, { left: 0, top: 0, width: 1000, height: 60 })
    setRect(doc.querySelector('#wide')!, { left: 800, top: 80, width: 400, height: 40 })
    const scroller = doc.querySelector('#scroller')!
    setRect(scroller, { left: 0, top: 140, width: 300, height: 40 })
    setScrollBox(scroller, {
      clientWidth: 300,
      clientHeight: 40,
      scrollWidth: 900,
      scrollHeight: 40
    })
    setRect(doc.querySelector('#in-scroller')!, { left: 500, top: 140, width: 700, height: 40 })
    const clipped = doc.querySelector('#clipped')!
    setRect(clipped, { left: 0, top: 200, width: 100, height: 24 })
    setScrollBox(clipped, {
      clientWidth: 100,
      clientHeight: 24,
      scrollWidth: 240,
      scrollHeight: 24
    })
    const ellipsis = doc.querySelector('#ellipsis')!
    setRect(ellipsis, { left: 0, top: 240, width: 100, height: 24 })
    setScrollBox(ellipsis, {
      clientWidth: 100,
      clientHeight: 24,
      scrollWidth: 240,
      scrollHeight: 24
    })
    setRect(doc.querySelector('#btn-a')!, { left: 10, top: 300, width: 100, height: 40 })
    setRect(doc.querySelector('#btn-b')!, { left: 40, top: 300, width: 100, height: 40 })
    setRect(doc.querySelector('#icon')!, { left: 200, top: 300, width: 20, height: 20 })
    setRect(doc.querySelector('#svg-child')!, { left: 200, top: 300, width: 20, height: 20 })

    const outline = await inspectLayoutWithCdp(
      async (_method, params) => ({
        result: { value: win.eval(String(params?.expression)) }
      }),
      'https://example.test/page'
    )
    expect(outline.origin).toBe('https://example.test/page')
    expect(outline.summary.viewport).toEqual({ width: 1000, height: 600, scrollX: 0, scrollY: 0 })
    expect(outline.summary.scrollSize).toEqual({ width: 1300, height: 900 })
    expect(outline.summary.fontFamilies).toContain('Inter')
    expect(outline.summary.textColors).toContain('rgb(10, 10, 10)')
    expect(outline.summary.backgroundColors).toContain('rgb(255, 255, 255)')
    expect(outline.summary.cssVariables['--brand']).toBe('#123456')

    const kinds = outline.problems.map((p) => `${p.kind}:${p.selector}`)
    expect(kinds).toContain('off-frame:div#wide')
    expect(kinds).not.toContain('off-frame:div#in-scroller')
    expect(kinds).toContain('clipped:p#clipped')
    expect(kinds).not.toContain('clipped:p#ellipsis')
    expect(kinds).toContain('overlap:button#btn-a')
    expect(outline.problems.every((p) => p.candidate === true)).toBe(true)
    expect(outline.nodes.some((n) => n.selector.includes('svg-child'))).toBe(false)

    const targeted = await inspectLayoutWithCdp(
      async (_method, params) => ({
        result: { value: win.eval(String(params?.expression)) }
      }),
      'https://example.test/page',
      { selectors: ['#hdr', '#hidden', '.does-not-exist', '[[invalid'] }
    )
    expect(targeted.nodes.map((n) => n.selector)).toEqual(['header#hdr'])
    expect(targeted.unmatched).toEqual(['#hidden', '.does-not-exist', '[[invalid'])
    expect(targeted.unmatchedDetails).toEqual([
      { selector: '#hidden', reason: 'no_match' },
      { selector: '.does-not-exist', reason: 'no_match' },
      { selector: '[[invalid', reason: 'invalid_selector' }
    ])

    const cappedExpr = buildInspectLayoutExpression({ selectors: [], maxNodes: 2, maxProblems: 1 })
    const capped = win.eval(cappedExpr) as {
      nodes: unknown[]
      truncatedNodes: boolean
      problems: unknown[]
      truncatedProblems: boolean
    }
    expect(capped.nodes).toHaveLength(2)
    expect(capped.truncatedNodes).toBe(true)
    expect(capped.problems).toHaveLength(1)
    expect(capped.truncatedProblems).toBe(true)

    await expect(
      inspectLayoutWithCdp(
        async () => ({ exceptionDetails: { text: 'boom' } }),
        'https://example.test/'
      )
    ).rejects.toMatchObject({ code: 'browser_eval_error' })
    await expect(
      inspectLayoutWithCdp(async () => ({ result: { value: 'bad' } }), 'https://example.test/')
    ).rejects.toMatchObject({ code: 'browser_error' })

    await win.close()
  })
})
