// @vitest-environment happy-dom
import { createElement } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  clampRegionPct,
  createRegionComment,
  deleteRegionComment,
  formatArtifactRegionCommentsForAgent,
  normalizeRegionRect,
  parseArtifactRegionComments,
  serializeArtifactRegionComments,
  toggleRegionCommentStatus,
  updateRegionCommentNote,
  type ArtifactRegionComment
} from './artifact-region-comments'
import { ArtifactRegionCommentOverlay } from './ArtifactRegionCommentOverlay'
import { buildInlineGenUiSrcDoc, InlineGenUiCard } from './InlineGenUiCard'

afterEach(() => {
  cleanup()
})

describe('artifact-region-comments state & serialization', () => {
  it('clamps and normalizes drag rectangles in any direction', () => {
    expect(clampRegionPct(-10)).toBe(0)
    expect(clampRegionPct(125.4)).toBe(100)
    expect(normalizeRegionRect(70, 60, 20, 15)).toEqual({
      xPct: 20,
      yPct: 15,
      wPct: 50,
      hPct: 45
    })
    const clickPin = normalizeRegionRect(98, 97, 98.2, 97.1)
    expect(clickPin.xPct + clickPin.wPct).toBeLessThanOrEqual(100)
    expect(clickPin.yPct + clickPin.hPct).toBeLessThanOrEqual(100)
    expect(clickPin.wPct).toBeGreaterThanOrEqual(2)
  })

  it('creates, edits, toggles status, deletes, and serializes comments', () => {
    let list = createRegionComment(
      [],
      { xPct: 12, yPct: 20, wPct: 30, hPct: 15 },
      '  Fix CTA contrast  ',
      { id: 'pin-1', now: 1000 }
    )
    expect(list).toHaveLength(1)
    expect(list[0].note).toBe('Fix CTA contrast')
    expect(list[0].status).toBe('open')

    list = updateRegionCommentNote(list, 'pin-1', 'Raise button contrast to AA')
    expect(list[0].note).toBe('Raise button contrast to AA')

    list = toggleRegionCommentStatus(list, 'pin-1')
    expect(list[0].status).toBe('resolved')

    const serialized = serializeArtifactRegionComments(list)
    const parsed = parseArtifactRegionComments(serialized)
    expect(parsed).toEqual([
      {
        id: 'pin-1',
        xPct: 12,
        yPct: 20,
        wPct: 30,
        hPct: 15,
        note: 'Raise button contrast to AA',
        status: 'resolved'
      }
    ])

    expect(deleteRegionComment(list, 'pin-1')).toEqual([])
    expect(parseArtifactRegionComments('not-json')).toEqual([])
  })

  it('formats numbered open region comments for the agent', () => {
    const comments: ArtifactRegionComment[] = [
      {
        id: 'p1',
        xPct: 10,
        yPct: 25,
        wPct: 40,
        hPct: 20,
        note: 'Tighten hero padding',
        status: 'open'
      },
      {
        id: 'p2',
        xPct: 55,
        yPct: 10,
        wPct: 20,
        hPct: 12,
        note: 'Already fixed',
        status: 'resolved'
      }
    ]
    const prompt = formatArtifactRegionCommentsForAgent(comments, {
      artifactTitle: 'Pricing Mockup',
      artifactKind: 'mockup',
      artifactUrl: 'https://ceruden.local/mock'
    })
    expect(prompt).toContain('Ceruden Artifact Region Feedback (mockup)')
    expect(prompt).toContain('Artifact: Pricing Mockup')
    expect(prompt).toContain('1. [x=10%, y=25%, w=40%, h=20%] (open): Tighten hero padding')
    expect(prompt).not.toContain('Already fixed')

    const allPrompt = formatArtifactRegionCommentsForAgent(comments, { includeResolved: true })
    expect(allPrompt).toContain('Already fixed')
    expect(formatArtifactRegionCommentsForAgent([])).toBe('')
  })
})

describe('ArtifactRegionCommentOverlay & InlineGenUiCard', () => {
  it('renders numbered pins and sends formatted feedback to agent', () => {
    const onSend = vi.fn()
    const onChange = vi.fn()
    const pins: ArtifactRegionComment[] = [
      {
        id: 'p1',
        xPct: 15,
        yPct: 20,
        wPct: 25,
        hPct: 18,
        note: 'Align chart labels',
        status: 'open'
      }
    ]
    render(
      createElement(ArtifactRegionCommentOverlay, {
        comments: pins,
        onChange,
        active: true,
        artifactTitle: 'Telemetry Chart',
        artifactKind: 'screenshot',
        onSendToAgent: onSend
      })
    )
    fireEvent.click(screen.getByRole('button', { name: /Send all pins to agent/i }))
    expect(onSend).toHaveBeenCalledTimes(1)
    expect(onSend.mock.calls[0][0]).toContain('Align chart labels')

    fireEvent.click(screen.getByRole('button', { name: /Select pinned region 1/i }))
    fireEvent.click(screen.getByRole('button', { name: /Resolve comment/i }))
    expect(onChange).toHaveBeenCalledWith([{ ...pins[0], status: 'resolved' }])
  })

  it('builds sandboxed GenUI srcDoc injecting active theme tokens and renders sandbox="allow-scripts"', () => {
    const srcDoc = buildInlineGenUiSrcDoc({
      html: '<div class="metric">42ms</div>',
      title: 'Latency Gauge',
      colorScheme: 'dark',
      tokens: { '--background': 'rgb(20, 18, 15)', '--primary': 'rgb(15, 79, 120)' }
    })
    expect(srcDoc).toContain('color-scheme: dark;')
    expect(srcDoc).toContain('--background: rgb(20, 18, 15);')
    expect(srcDoc).toContain('--primary: rgb(15, 79, 120);')
    expect(srcDoc).toContain('<div class="metric">42ms</div>')

    const { container } = render(
      createElement(InlineGenUiCard, {
        svg: "<svg><circle r='10' /></svg>",
        title: 'Sparkline'
      })
    )
    const iframe = container.querySelector('iframe')
    expect(iframe).not.toBeNull()
    expect(iframe?.getAttribute('sandbox')).toBe('allow-scripts')
    expect(iframe?.getAttribute('srcdoc')).toContain('ceruden-genui-svg')
  })
})
