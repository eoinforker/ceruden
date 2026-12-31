import { describe, expect, it } from 'vitest'
import {
  addGuide,
  computeRulerTicks,
  formatGuidesForAgent,
  moveGuide,
  removeGuide,
  snapToGuides
} from './rulers-guides'

describe('ceruden studio rulers & guides', () => {
  it('computes major and minor CSS-pixel ruler ticks and adapts step for zoom', () => {
    const standard = computeRulerTicks(300, { zoom: 1 })
    expect(standard.majorStepPx).toBe(100)
    expect(standard.minorStepPx).toBe(20)
    const majors = standard.ticks.filter((tick) => tick.major)
    expect(majors.map((tick) => tick.label)).toEqual(['0', '100', '200', '300'])

    const zoomedOut = computeRulerTicks(500, { zoom: 0.4 })
    expect(zoomedOut.majorStepPx).toBeGreaterThanOrEqual(200)
    expect(computeRulerTicks(0).ticks).toHaveLength(0)
  })

  it('adds, snaps, moves, respects locks, and removes alignment guides', () => {
    let guides = addGuide([], {
      id: 'gx-1',
      orientation: 'vertical',
      positionPx: 120.4,
      label: 'Content left'
    })
    guides = addGuide(guides, {
      id: 'gy-1',
      orientation: 'horizontal',
      positionPx: -12,
      locked: true
    })
    expect(guides).toHaveLength(2)
    expect(guides[0].positionPx).toBe(120.5)
    expect(guides[1].positionPx).toBe(0)

    const snapped = snapToGuides(118, [100, 120, 200], 4)
    expect(snapped).toEqual({ positionPx: 120, snappedTo: 120, deltaPx: 2 })

    guides = moveGuide(guides, 'gx-1', 198, { snapTargets: [200], snapTolerancePx: 4, maxPx: 1440 })
    expect(guides.find((g) => g.id === 'gx-1')?.positionPx).toBe(200)

    // Locked guide does not move
    guides = moveGuide(guides, 'gy-1', 80)
    expect(guides.find((g) => g.id === 'gy-1')?.positionPx).toBe(0)

    guides = removeGuide(guides, 'gx-1')
    expect(guides).toHaveLength(1)
    expect(guides[0].id).toBe('gy-1')
  })

  it('serializes guides into sorted agent Markdown with viewport percentages', () => {
    expect(formatGuidesForAgent([])).toBe('')
    let guides = addGuide([], {
      id: 'v2',
      orientation: 'vertical',
      positionPx: 720,
      label: 'Center'
    })
    guides = addGuide(guides, { id: 'v1', orientation: 'vertical', positionPx: 144 })
    guides = addGuide(guides, { id: 'h1', orientation: 'horizontal', positionPx: 90, label: 'Nav' })

    const md = formatGuidesForAgent(guides, {
      pageUrl: 'http://localhost:5173/dashboard',
      viewportWidth: 1440,
      viewportHeight: 900
    })
    expect(md).toContain('## Ceruden Studio Alignment Guides')
    expect(md).toContain('Viewport: 1440x900 CSS px')
    expect(md).toContain('- x=144px (10.0%)')
    expect(md).toContain('- x=720px (50.0%) — Center')
    expect(md).toContain('- y=90px (10.0%) — Nav')
    expect(md.indexOf('x=144px')).toBeLessThan(md.indexOf('x=720px'))
  })
})
