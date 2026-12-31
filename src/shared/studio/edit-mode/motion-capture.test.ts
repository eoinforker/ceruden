import { describe, expect, it } from 'vitest'
import {
  extractKeyframes,
  formatMotionBriefForAgent,
  recordPointerSample,
  recordTranscriptSegment,
  startSession,
  stopSession
} from './motion-capture'

describe('ceruden studio voice + pointer motion capture', () => {
  it('correlates spoken transcript segments with nearest pointer coordinates and selectors', () => {
    let session = startSession({
      id: 'mot-1',
      pageUrl: 'http://localhost:5173/settings',
      viewportWidth: 1440,
      viewportHeight: 900,
      startedAt: 1000
    })

    session = recordPointerSample(session, {
      tMs: 200,
      x: 420,
      y: 180,
      selector: 'button.menu-trigger',
      label: 'Menu trigger',
      kind: 'click'
    })
    session = recordPointerSample(session, {
      tMs: 650,
      x: 455,
      y: 260,
      selector: 'div.popover-panel',
      label: 'Popover panel',
      kind: 'glitch'
    })
    session = recordTranscriptSegment(session, {
      startMs: 500,
      endMs: 900,
      text: 'The dropdown flickers and clips over the divider here'
    })
    session = stopSession(session, 2400)

    // Recording after stop is ignored
    const afterStop = recordPointerSample(session, {
      tMs: 1800,
      x: 10,
      y: 10,
      selector: 'body',
      kind: 'click'
    })
    expect(afterStop.samples).toHaveLength(2)

    const frames = extractKeyframes(session)
    expect(frames.length).toBeGreaterThanOrEqual(2)
    const glitchFrame = frames.find((frame) => frame.selector === 'div.popover-panel')
    expect(glitchFrame).toBeDefined()
    expect(glitchFrame?.x).toBe(455)
    expect(glitchFrame?.y).toBe(260)
    expect(glitchFrame?.narration).toContain('dropdown flickers')

    const brief = formatMotionBriefForAgent(session)
    expect(brief).toContain('## Ceruden Studio Narrated Motion Capture')
    expect(brief).toContain('div.popover-panel')
    expect(brief).toContain('(455, 260)')
    expect(brief).toContain('The dropdown flickers and clips over the divider here')
  })

  it('throttles redundant move noise and returns empty brief when session has no events', () => {
    let session = startSession({ pageUrl: 'http://localhost:5173', startedAt: 0 })
    expect(formatMotionBriefForAgent(session)).toBe('')

    session = recordPointerSample(session, {
      tMs: 10,
      x: 100,
      y: 100,
      selector: 'main',
      kind: 'move'
    })
    session = recordPointerSample(session, {
      tMs: 15,
      x: 101,
      y: 101,
      selector: 'main',
      kind: 'move'
    })
    expect(session.samples).toHaveLength(1)

    session = recordPointerSample(session, {
      tMs: 600,
      x: 220,
      y: 140,
      selector: 'footer',
      kind: 'move'
    })
    expect(session.samples).toHaveLength(2)
    expect(extractKeyframes(session).length).toBeGreaterThanOrEqual(1)
  })
})
