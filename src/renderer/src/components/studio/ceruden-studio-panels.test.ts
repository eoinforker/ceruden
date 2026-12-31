// @vitest-environment happy-dom

import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  addGuide,
  createInitialCritiqueState,
  critiqueReducer,
  formatGuidesForAgent,
  parseCritiqueStreamBlock
} from '../../../../shared/studio'
import { getCerudenCanvasApi, getCerudenStudioApi } from './ceruden-bridge-api'
import { startStudioSpeechCapture } from './studio-speech-capture'

afterEach(() => {
  delete (window as { api?: unknown }).api
  vi.restoreAllMocks()
})

describe('ceruden studio renderer bridges & wiring', () => {
  it('resolves optional-chained studio and canvas preload bridges safely when absent or present', async () => {
    expect(getCerudenStudioApi()).toBeUndefined()
    expect(getCerudenCanvasApi()).toBeUndefined()

    const saveDesignRules = vi.fn(async () => ({
      path: '/tmp/ws/DESIGN.md',
      bytesWritten: 128
    }))
    const promoteToVite = vi.fn(async () => ({
      projectDir: '/tmp/ceruden-demo',
      filesWritten: ['package.json', 'index.html']
    }))

    ;(window as { api?: unknown }).api = {
      cerudenTools: {
        studio: { saveDesignRules },
        canvas: { promoteToVite }
      }
    }

    const rulesResult = await getCerudenStudioApi()?.saveDesignRules?.({
      workspacePath: '/tmp/ws',
      rulesMarkdown: '## Ceruden Design Memory'
    })
    expect(rulesResult?.bytesWritten).toBe(128)

    const viteResult = await getCerudenCanvasApi()?.promoteToVite?.({
      targetDir: '/tmp',
      projectName: 'ceruden-demo',
      html: '<h1>Hello</h1>',
      css: 'h1 { margin: 0; }'
    })
    expect(viteResult?.projectDir).toBe('/tmp/ceruden-demo')
  })

  it('gracefully returns null when Web Speech API is unavailable and feeds parsed critique replies', () => {
    expect(
      startStudioSpeechCapture({
        onTranscript: () => {},
        onError: () => {}
      })
    ).toBeNull()

    const reply = [
      '1. **Designer** — 8.8/10 — Crisp grid',
      '2. **Engineer** — 9.0/10 — Clean DOM',
      '3. **Accessibility** — 8.9/10 — AA contrast',
      '4. **Copy** — 8.7/10 — Clear verbs',
      '5. **Product** — 9.1/10 — Focused CTA',
      '**Verdict**: Ship'
    ].join('\n')

    const parsed = parseCritiqueStreamBlock(reply, {
      runId: 'ui-run-1',
      includeRunStarted: true,
      threshold: 8.5,
      scale: 10
    })
    let state = createInitialCritiqueState()
    for (const action of parsed.actions) {
      state = critiqueReducer(state, action)
    }
    expect(state.phase).toBe('shipped')

    const guides = addGuide([], { orientation: 'vertical', positionPx: 240, label: 'Sidebar' })
    expect(formatGuidesForAgent(guides, { pageUrl: 'http://localhost:5173' })).toContain('x=240px')
  })
})
