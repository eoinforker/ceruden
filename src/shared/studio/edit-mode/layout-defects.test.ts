import { describe, expect, it } from 'vitest'
import {
  buildLayoutDefectDetectorScript,
  createMultiViewportVerificationPlan,
  createVisualVerificationState,
  detectLayoutDefectsFromBoxes,
  formatLayoutDefectsForAgent,
  markVisualVerificationSeenByModel,
  MULTI_VIEWPORT_TARGETS,
  parseLayoutDefectScriptResult,
  recordViewportCapture,
  type RenderedBoxSample
} from './layout-defects'

function makeBox(overrides: Partial<RenderedBoxSample>): RenderedBoxSample {
  return {
    selector: 'div.card',
    label: 'div.card',
    tagName: 'div',
    rect: { x: 16, y: 16, width: 200, height: 48 },
    scrollWidth: 200,
    clientWidth: 200,
    scrollHeight: 48,
    clientHeight: 48,
    overflowX: 'visible',
    overflowY: 'visible',
    interactive: false,
    hasText: true,
    ...overrides
  }
}

describe('ceruden studio rendered layout-defects & multi-viewport verification', () => {
  it('defines the 3 canonical viewport targets (1440, 820, 390)', () => {
    const plan = createMultiViewportVerificationPlan('http://localhost:5173/pricing', 1000)
    expect(MULTI_VIEWPORT_TARGETS.map((t) => [t.preset, t.width, t.height])).toEqual([
      ['desktop', 1440, 900],
      ['tablet', 820, 1180],
      ['mobile', 390, 844]
    ])
    expect(plan.targets).toHaveLength(3)
    expect(plan.pageUrl).toBe('http://localhost:5173/pricing')
  })

  it('detects off-frame, clipped, and overlapping rendered boxes without false container overlaps', () => {
    const boxes: RenderedBoxSample[] = [
      // Parent container encompassing child should NOT trigger overlap
      makeBox({
        selector: 'section.hero',
        label: 'section.hero',
        rect: { x: 0, y: 0, width: 390, height: 300 },
        hasText: false
      }),
      // Off-frame right overflow on mobile 390
      makeBox({
        selector: 'button.cta-wide',
        label: 'button.cta-wide',
        tagName: 'button',
        interactive: true,
        rect: { x: 260, y: 40, width: 180, height: 44 }
      }),
      // Clipped text box
      makeBox({
        selector: 'p.badge',
        label: 'p.badge',
        rect: { x: 16, y: 120, width: 120, height: 24 },
        overflowX: 'hidden',
        scrollWidth: 168,
        clientWidth: 120
      }),
      // Two overlapping buttons
      makeBox({
        selector: 'button.save',
        label: 'button.save',
        tagName: 'button',
        interactive: true,
        rect: { x: 20, y: 200, width: 120, height: 40 }
      }),
      makeBox({
        selector: 'button.cancel',
        label: 'button.cancel',
        tagName: 'button',
        interactive: true,
        rect: { x: 60, y: 204, width: 120, height: 40 }
      })
    ]

    const defects = detectLayoutDefectsFromBoxes(boxes, { width: 390, height: 844 })
    expect(defects.map((d) => d.kind)).toEqual(['off-frame', 'clipped', 'overlap'])
    expect(defects[0].overflowPx).toBe(50)
    expect(defects[1].overflowPx).toBe(48)
    expect(defects[2].peerSelector).toBe('button.cancel')
  })

  it('tracks captured vs seenByModel distinctly and invalidates seenByModel on fresh capture', () => {
    const script = buildLayoutDefectDetectorScript({ settleAnimations: true, waitForFonts: true })
    expect(script).toContain('document.fonts.ready')
    expect(script).toContain('getAnimations')

    const parsed = parseLayoutDefectScriptResult(
      {
        viewportWidth: 390,
        viewportHeight: 844,
        fontsReady: true,
        settledAnimations: 2,
        scannedElements: 1,
        boxes: [
          makeBox({
            selector: 'div.wide',
            label: 'div.wide',
            rect: { x: 0, y: 0, width: 450, height: 32 }
          })
        ]
      },
      'mobile',
      5000
    )
    expect(parsed).not.toBeNull()
    expect(parsed?.telemetry.fontsReady).toBe(true)
    expect(parsed?.telemetry.settledAnimations).toBe(2)

    let state = createVisualVerificationState()
    expect(state.status).toBe('unverified')

    state = recordViewportCapture(state, 'mobile', parsed!, 5001)
    expect(state.status).toBe('captured')
    expect(state.seenByModelViewports).toEqual([])
    expect(state.defectCount).toBe(1)

    state = markVisualVerificationSeenByModel(state, ['mobile'], 5002)
    expect(state.status).toBe('seenByModel')
    expect(state.seenByModelViewports).toEqual(['mobile'])

    // Fresh capture on mobile resets status back to captured until model inspects again
    state = recordViewportCapture(state, 'mobile', parsed!, 5003)
    expect(state.status).toBe('captured')
    expect(state.seenByModelViewports).toEqual([])

    const md = formatLayoutDefectsForAgent([parsed!], 'http://localhost:5173')
    expect(md).toContain('mobile (390x844)')
    expect(md).toContain('[off-frame]')
  })
})
