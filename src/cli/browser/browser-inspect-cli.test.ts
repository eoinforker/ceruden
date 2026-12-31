import { afterEach, describe, expect, it, vi } from 'vitest'
import type { BrowserInspectResult } from '../../shared/browser/runtime/runtime-browser-contracts'
import { parseArgs, validateCommandAndFlags } from '../arguments/args'
import { specPaths } from '../discovery/command-spec'
import type { HandlerContext } from '../dispatch/dispatch'
import { BROWSER_BASIC_COMMAND_SPECS } from '../specs/browser-basic'
import { formatInspect, formatScreenshot } from './browser-format'
import { BROWSER_NAV_HANDLERS } from './browser-nav'

vi.mock('./browser-command-target', () => ({
  getBrowserCommandTarget: vi.fn(async () => ({}))
}))

const COMMAND_PATHS = BROWSER_BASIC_COMMAND_SPECS.flatMap((spec) => specPaths(spec))

function makeInspectResult(overrides: Partial<BrowserInspectResult> = {}): BrowserInspectResult {
  return {
    origin: 'https://example.test/',
    summary: {
      viewport: { width: 1280, height: 720, scrollX: 0, scrollY: 0 },
      scrollSize: { width: 1280, height: 1400 },
      fontFamilies: ['Inter'],
      fontSizes: ['16px'],
      textColors: ['rgb(17, 17, 17)'],
      backgroundColors: ['rgb(255, 255, 255)'],
      borderRadii: ['8px'],
      boxShadows: [],
      cssVariables: { '--bg': '#fff' },
      sampledElements: 12
    },
    nodes: [],
    truncatedNodes: false,
    unmatched: [],
    unmatchedDetails: [],
    problems: [],
    truncatedProblems: false,
    ...overrides
  }
}

async function runNav(argv: string[], result: unknown, json = false) {
  const parsed = parseArgs(argv, COMMAND_PATHS, BROWSER_BASIC_COMMAND_SPECS)
  validateCommandAndFlags(BROWSER_BASIC_COMMAND_SPECS, parsed)
  const key = parsed.commandPath.join(' ')
  const call = vi.fn(async () => ({ id: 'req-1', ok: true, result, _meta: { runtimeId: 'host' } }))
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  await BROWSER_NAV_HANDLERS[key]({
    flags: parsed.flags,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: handler only invokes client.call.
    client: { call } as unknown as HandlerContext['client'],
    cwd: process.cwd(),
    json
  })
  return { call, stdout: log.mock.calls.map((args) => String(args[0])).join('\n') }
}

afterEach(() => {
  vi.restoreAllMocks()
  process.exitCode = undefined
})

describe('browser inspect and capture hygiene CLI', () => {
  it('parses repeated --selector and --max-nodes and sets exitCode=1 only when --fail-on-problems hits defects', async () => {
    const clean = await runNav(
      [
        'inspect',
        '--selector',
        '.hero',
        '--selector',
        'nav > a',
        '--max-nodes',
        '12',
        '--fail-on-problems'
      ],
      makeInspectResult()
    )
    expect(clean.call).toHaveBeenCalledWith('browser.inspect', {
      selectors: ['.hero', 'nav > a'],
      maxNodes: 12
    })
    expect(process.exitCode).toBeUndefined()

    const withProblem = makeInspectResult({
      unmatched: ['.missing'],
      unmatchedDetails: [{ selector: '.missing', reason: 'no_match' }],
      problems: [
        {
          kind: 'off-frame',
          selector: 'div.wide',
          detail: 'Extends past viewport right (1400px > 1280px)',
          rect: { x: 100, y: 0, width: 1300, height: 40 },
          candidate: true
        }
      ]
    })

    await runNav(['inspect'], withProblem)
    expect(process.exitCode).toBeUndefined()

    const failing = await runNav(['inspect', '--fail-on-problems'], withProblem)
    expect(process.exitCode).toBe(1)
    expect(failing.stdout).toContain('problems (candidates): 1')
    expect(failing.stdout).toContain('[off-frame] div.wide')
    expect(failing.stdout).toContain('.missing (no_match)')
  })

  it('forwards capture hygiene flags and rejects out-of-range --delay-ms', async () => {
    const shot = await runNav(
      ['screenshot', '--wait-for-fonts', '--finish-animations', '--delay-ms', '250'],
      { data: '', format: 'png', changed: false }
    )
    expect(shot.call).toHaveBeenCalledWith(
      'browser.screenshot',
      {
        format: undefined,
        ifChanged: undefined,
        annotate: undefined,
        waitForFonts: true,
        finishAnimations: true,
        delayMs: 250
      },
      { timeoutMs: 18_750 }
    )

    const full = await runNav(
      ['full-screenshot', '--format', 'jpeg', '--wait-for-fonts', '--delay-ms', '500'],
      { data: '', format: 'jpeg', cropped: false }
    )
    expect(full.call).toHaveBeenCalledWith(
      'browser.fullScreenshot',
      { format: 'jpeg', waitForFonts: true, delayMs: 500 },
      { timeoutMs: 64_000 }
    )

    await expect(runNav(['screenshot', '--delay-ms', '-1'], {})).rejects.toMatchObject({
      code: 'invalid_argument'
    })
    await expect(runNav(['screenshot', '--delay-ms', '10001'], {})).rejects.toMatchObject({
      code: 'invalid_argument'
    })
    await expect(runNav(['inspect', '--selector', ''], {})).rejects.toMatchObject({
      code: 'invalid_argument'
    })
    await expect(runNav(['inspect', '--max-nodes', '201'], {})).rejects.toMatchObject({
      code: 'invalid_argument'
    })
  })

  it('renders crop notice on formatScreenshot and concise summary on formatInspect', () => {
    const text = formatScreenshot({
      format: 'png',
      path: '/tmp/shot.png',
      cropped: true,
      cropInfo: {
        reason: 'pixel_budget',
        note: 'Capped to 1600x20000px output for 1600x40000px CSS page (pixel_budget limit; downscaled to fit).',
        originalWidth: 1600,
        originalHeight: 40_000,
        capturedWidth: 1600,
        capturedHeight: 40_000,
        outputWidth: 1600,
        outputHeight: 20_000
      }
    })
    expect(text).toContain('Screenshot saved to /tmp/shot.png (png)')
    expect(text).toContain('Note: Capped to 1600x20000px output')
    expect(formatInspect(makeInspectResult())).toContain('viewport: 1280x720 (scroll 1280x1400)')
  })
})
