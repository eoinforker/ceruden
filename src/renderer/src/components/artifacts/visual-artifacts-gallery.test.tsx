// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setWebTeamInviteSession } from '@/web/pairing/web-team-invite-session'
import {
  readNativeChatCitations,
  registerActiveNativeChatComposerScope,
  resetNativeChatCitationsForTests
} from '@/components/native-chat/composer/cite/native-chat-cite-store'
import { VisualArtifactsGallery } from './VisualArtifactsGallery'
import { inferVisualArtifactKind, type VisualArtifactItem } from './visual-artifact-model'

const FIXED_NOW_MS = Date.parse('2026-12-30T07:00:00Z')

const SAMPLE_ARTIFACTS: readonly VisualArtifactItem[] = [
  {
    id: 'art-html',
    slug: 'launch-checklist',
    title: 'Launch checklist',
    kind: 'html',
    updatedAt: '2026-12-30T06:50:00Z',
    shareUrl: 'https://ceruden.app/a/launch-checklist',
    inlineHtml: '<div><h1>Checklist</h1><p>Ship calmly</p></div>'
  },
  {
    id: 'art-svg',
    slug: 'architecture-diagram',
    title: 'Architecture diagram',
    kind: 'svg',
    updatedAt: '2026-12-30T06:30:00Z',
    shareUrl: 'https://ceruden.app/a/architecture-diagram',
    inlineSvg: '<svg viewBox="0 0 80 40"><rect width="80" height="40" /></svg>'
  },
  {
    id: 'art-image',
    slug: 'hero-mockup',
    title: 'Hero mockup',
    kind: 'image',
    updatedAt: '2026-12-30T06:00:00Z',
    shareUrl: 'https://ceruden.app/a/hero-mockup',
    thumbnailUrl: 'https://ceruden.app/img/hero.png'
  },
  {
    id: 'art-chart',
    slug: 'latency-metrics',
    title: 'Latency metrics chart',
    kind: 'chart',
    updatedAt: '2026-12-30T05:00:00Z',
    shareUrl: 'https://ceruden.app/a/latency-metrics',
    chartValues: [20, 45, 35, 80, 65]
  },
  {
    id: 'art-md',
    slug: 'release-notes',
    title: 'Release notes',
    kind: 'markdown',
    updatedAt: '2026-12-30T04:00:00Z',
    shareUrl: 'https://ceruden.app/a/release-notes',
    previewText: '# v1.5\nCalm light theme and Visual Artifacts Gallery.'
  },
  {
    id: 'art-diff',
    slug: 'sync-banner-fix',
    title: 'Sync banner diff',
    kind: 'diff',
    updatedAt: '2026-12-30T03:00:00Z',
    shareUrl: 'https://ceruden.app/a/sync-banner-fix',
    previewText: '- const stale = true\n+ const stale = false'
  }
]

beforeEach(() => {
  setWebTeamInviteSession(null)
  resetNativeChatCitationsForTests()
})

afterEach(() => {
  cleanup()
  setWebTeamInviteSession(null)
  resetNativeChatCitationsForTests()
})

describe('VisualArtifactsGallery', () => {
  it('infers all six artifact kinds from content type, filename, and title', () => {
    expect(inferVisualArtifactKind('text/html', 'index.html', 'Preview')).toBe('html')
    expect(inferVisualArtifactKind('image/svg+xml', 'flow.svg', 'Flow')).toBe('svg')
    expect(inferVisualArtifactKind('image/png', 'shot.png', 'Shot')).toBe('image')
    expect(inferVisualArtifactKind('text/html', 'funnel.html', 'Signup funnel')).toBe('chart')
    expect(inferVisualArtifactKind('text/markdown', 'README.md', 'Notes')).toBe('markdown')
    expect(inferVisualArtifactKind('text/x-diff', 'fix.patch', 'Fix')).toBe('diff')
  })

  it('renders a 2-column gallery with thumbnails, filters, preview click, copy link, and Cite', async () => {
    registerActiveNativeChatComposerScope('gallery-scope')
    const onOpen = vi.fn()
    const onCopyLink = vi.fn().mockResolvedValue(true)

    const { container } = render(
      <VisualArtifactsGallery
        items={SAMPLE_ARTIFACTS}
        nowMs={FIXED_NOW_MS}
        onOpen={onOpen}
        onCopyLink={onCopyLink}
      />
    )

    const grid = container.querySelector('[data-visual-artifacts-grid]')
    expect(grid?.className).toContain('grid-cols-2')

    for (const kind of ['html', 'svg', 'image', 'chart', 'markdown', 'diff']) {
      expect(container.querySelector(`[data-artifact-thumbnail="${kind}"]`)).toBeTruthy()
    }

    // Filter by kind
    fireEvent.click(screen.getByRole('button', { name: 'Diff' }))
    expect(screen.getByText('Sync banner diff')).toBeTruthy()
    expect(screen.queryByText('Launch checklist')).toBeNull()

    // Reset back to All and search by title
    fireEvent.click(screen.getByRole('button', { name: 'All' }))
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search artifacts' }), {
      target: { value: 'checklist' }
    })
    expect(screen.getByText('Launch checklist')).toBeTruthy()
    expect(screen.queryByText('Hero mockup')).toBeNull()

    // Click to open/preview
    fireEvent.click(screen.getByRole('button', { name: 'Preview Launch checklist' }))
    expect(onOpen).toHaveBeenCalledWith(SAMPLE_ARTIFACTS[0])

    // 1-click Copy Link
    fireEvent.click(screen.getByRole('button', { name: 'Copy link for Launch checklist' }))
    expect(onCopyLink).toHaveBeenCalledWith('https://ceruden.app/a/launch-checklist')
    await waitFor(() => {
      expect(screen.getByText('Copied')).toBeTruthy()
    })

    // 1-click Cite inserts Artifact chip into the active composer scope
    fireEvent.click(screen.getByRole('button', { name: 'Cite Launch checklist' }))
    const citations = readNativeChatCitations('gallery-scope')
    expect(citations).toHaveLength(1)
    expect(citations[0]).toMatchObject({
      id: 'artifact:launch-checklist',
      kind: 'artifact',
      title: 'Launch checklist',
      url: 'https://ceruden.app/a/launch-checklist'
    })
  })

  it('hides Cite buttons in viewer read-only sessions while preserving preview and copy link', () => {
    setWebTeamInviteSession({
      botId: 'bot-1',
      role: 'viewer',
      memberId: 'mem-1',
      inviteId: 'inv-1',
      displayName: 'Viewer'
    })

    render(
      <VisualArtifactsGallery
        items={SAMPLE_ARTIFACTS.slice(0, 2)}
        nowMs={FIXED_NOW_MS}
        onOpen={vi.fn()}
      />
    )

    expect(screen.queryByRole('button', { name: /Cite / })).toBeNull()
    expect(screen.getByRole('button', { name: 'Preview Launch checklist' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Copy link for Launch checklist' })).toBeTruthy()
  })
})
