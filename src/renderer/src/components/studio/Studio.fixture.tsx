import type React from 'react'
import { useState, useSyncExternalStore } from 'react'
import { Lock } from 'lucide-react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import {
  emptyManualEditStyles,
  type CommentAnchor,
  type CommentThread,
  type CritiqueState,
  type ManualEditStyles,
  type SelectedElementSnapshot,
  type StudioToolMode,
  type StudioViewportPreset
} from '../../../../shared/studio'
import { AnchoredCommentsPanel } from './AnchoredCommentsPanel'
import { CritiqueTheaterPanel } from './CritiqueTheaterPanel'
import { ManualEditPanel } from './ManualEditPanel'
import { StudioToolbar } from './StudioToolbar'
import './studio-preview-themes.css'
import './studio.css'

const SAMPLE_SELECTED: SelectedElementSnapshot = {
  id: 'path-0-2-1',
  selector: 'button.cta-primary',
  path: 'path-0-2-1',
  tagName: 'button',
  className: 'cta-primary',
  label: 'button.cta-primary',
  kind: 'text',
  text: 'Continue to payment',
  isTextLeaf: true,
  rect: { x: 48, y: 268, width: 268, height: 40 },
  isLayoutContainer: true,
  styles: {
    ...emptyManualEditStyles(),
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: '8px',
    paddingTop: '10px',
    paddingRight: '20px',
    paddingBottom: '10px',
    paddingLeft: '20px',
    marginTop: '16px',
    marginRight: '0px',
    marginBottom: '0px',
    marginLeft: '0px',
    width: '268px',
    height: '40px',
    minHeight: '36px',
    fontFamily: 'Inter, system-ui, sans-serif',
    fontSize: '13px',
    fontWeight: '600',
    lineHeight: '18px',
    letterSpacing: '-0.01em',
    textAlign: 'center',
    color: '#f6f9fc',
    backgroundColor: '#0a6496',
    opacity: '1',
    borderTopWidth: '0px',
    borderRightWidth: '0px',
    borderBottomWidth: '0px',
    borderLeftWidth: '0px',
    borderStyle: 'none',
    borderColor: '#0a6496',
    borderRadius: '999px',
    boxShadow: '0 2px 6px oklch(0 0 0 / 0.16)'
  }
}

const SAMPLE_ANCHOR: CommentAnchor = {
  elementId: 'path-0-2-1',
  selector: 'button.cta-primary',
  path: 'path-0-2-1',
  label: 'button.cta-primary',
  textQuote: 'Continue to payment',
  textPrefix: 'Promo EU20',
  textSuffix: '',
  relX: 0.5,
  relY: 0.5
}

const SAMPLE_THREADS: CommentThread[] = [
  {
    id: 'thread-1',
    workspaceId: 'fixture-ws',
    pageUrl: 'http://localhost:5173/checkout',
    number: 1,
    anchor: SAMPLE_ANCHOR,
    status: 'anchored',
    body: 'Make the primary CTA a full pill with a subtle lock icon and verify contrast in Hazel.',
    author: 'Maya',
    resolved: false,
    replies: [
      {
        id: 'reply-1',
        author: 'Eoin',
        body: 'Bumped radius to 999px and paired with 12px lock mark.',
        createdAt: 1
      }
    ],
    createdAt: 1,
    updatedAt: 2
  },
  {
    id: 'thread-2',
    workspaceId: 'fixture-ws',
    pageUrl: 'http://localhost:5173/checkout',
    number: 2,
    anchor: {
      ...SAMPLE_ANCHOR,
      elementId: 'path-0-1-0',
      selector: 'span.promo-badge',
      path: 'path-0-1-0',
      textQuote: 'Promo EU20 (post-VAT)'
    },
    status: 'stale',
    body: 'Align promo line baseline with the total amount.',
    author: 'Liam',
    resolved: false,
    replies: [],
    createdAt: 1,
    updatedAt: 1
  }
]

const SAMPLE_CRITIQUE: CritiqueState = {
  phase: 'shipped',
  runId: 'run-fixture-1',
  config: {
    cast: ['designer', 'critic', 'brand', 'a11y', 'copy'],
    maxRounds: 3,
    threshold: 8.5,
    scale: 10
  },
  warnings: [],
  final: {
    composite: 9.2,
    round: 2,
    status: 'shipped',
    summary:
      'Hierarchy, contrast, and checkout microcopy cleared the 8.5 target with zero must-fixes.'
  },
  rounds: [
    {
      n: 1,
      composite: 7.9,
      mustFix: 1,
      decision: 'continue',
      decisionReason: 'Increase CTA contrast on dark canvas',
      panelists: {}
    },
    {
      n: 2,
      composite: 9.2,
      mustFix: 0,
      decision: 'ship',
      decisionReason: 'All weighted panelists cleared threshold',
      panelists: {
        designer: {
          score: 9.3,
          verdict: 'Tight 20px card rhythm with clear visual anchor on the payment action.',
          dims: [{ name: 'Rhythm', score: 9.4, note: 'Balanced' }],
          mustFixes: []
        },
        critic: {
          score: 9.1,
          verdict: 'Primary action reads first; zero competing chrome inside the card.',
          dims: [{ name: 'Hierarchy', score: 9.2, note: 'Strong' }],
          mustFixes: []
        },
        brand: {
          score: 9,
          verdict: 'Warm surface palette paired with crisp forest accent stays on brand.',
          dims: [{ name: 'Tone', score: 9, note: 'On palette' }],
          mustFixes: []
        },
        a11y: {
          score: 9.8,
          verdict: 'AAA foreground contrast and crisp focus indicators across all controls.',
          dims: [{ name: 'Contrast', score: 9.8, note: 'AAA' }],
          mustFixes: []
        },
        copy: {
          score: 9.1,
          verdict: 'Specific, reassuring checkout wording with clear VAT note.',
          dims: [{ name: 'Clarity', score: 9.1, note: 'Concise' }],
          mustFixes: []
        }
      }
    }
  ]
}

function readDocumentDark(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
}

function subscribeDocumentDark(listener: () => void): () => void {
  if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') {
    return () => {}
  }
  const observer = new MutationObserver(listener)
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  return () => observer.disconnect()
}

function StudioPreviewHarness({ initialMode }: { initialMode: StudioToolMode }): React.JSX.Element {
  const isDark = useSyncExternalStore(subscribeDocumentDark, readDocumentDark, () => false)
  const themeVariant: 'daylight' | 'hazel' = isDark ? 'hazel' : 'daylight'
  const [mode, setMode] = useState<StudioToolMode>(initialMode)
  const [viewport, setViewport] = useState<StudioViewportPreset>('desktop')
  const [styles, setStyles] = useState<ManualEditStyles>(SAMPLE_SELECTED.styles)
  const [ctaText, setCtaText] = useState(SAMPLE_SELECTED.text)
  const [threads, setThreads] = useState<CommentThread[]>(SAMPLE_THREADS)
  const [activeThreadId, setActiveThreadId] = useState<string | null>('thread-1')

  return (
    <div
      data-ceruden-preview={themeVariant}
      className={themeVariant === 'hazel' ? 'dark' : undefined}
    >
      <div className="flex h-[620px] flex-col overflow-hidden rounded-xl border border-border bg-background text-foreground">
        <StudioToolbar
          mode={mode}
          viewport={viewport}
          canUndo
          canRedo={false}
          pendingEditCount={3}
          openCommentCount={threads.filter((item) => !item.resolved).length}
          canCopyForAgent
          onModeChange={setMode}
          onViewportChange={setViewport}
          onUndo={() => {}}
          onRedo={() => {}}
          onCopyForAgent={() => true}
          onClose={() => {}}
        />
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 items-center justify-center bg-muted p-8">
            <div className="flex w-full max-w-[360px] flex-col gap-3 rounded-2xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-foreground">Acme Checkout</span>
                <span className="text-2xs text-muted-foreground">EU · EUR</span>
              </div>
              <div className="flex flex-col gap-1 rounded-lg border border-border bg-background px-3 py-2">
                <span className="text-3xs text-muted-foreground">Shipping address</span>
                <span className="text-xs font-medium text-foreground">Torstraße 112, Berlin</span>
              </div>
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">Promo EU20 (post-VAT)</span>
                <span className="font-semibold text-foreground tabular-nums">€148.00</span>
              </div>
              <button
                type="button"
                className="mt-1 inline-flex items-center justify-center gap-1.5 border border-primary bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground"
                style={{
                  borderRadius: styles.borderRadius,
                  gap: styles.gap,
                  fontSize: styles.fontSize
                }}
              >
                <Lock className="size-3" />
                <span>{ctaText}</span>
              </button>
            </div>
          </div>
          <aside className="studio-drawer">
            {mode === 'comment' ? (
              <AnchoredCommentsPanel
                threads={threads}
                activeThreadId={activeThreadId}
                draftAnchor={null}
                onRequestNewPin={() => {}}
                onCancelDraft={() => {}}
                onCreateThread={() => {}}
                onSelectThread={setActiveThreadId}
                onAddReply={(threadId, body) =>
                  setThreads((prev) =>
                    prev.map((item) =>
                      item.id === threadId
                        ? {
                            ...item,
                            replies: [
                              ...item.replies,
                              { id: `r-${Date.now()}`, author: 'You', body, createdAt: Date.now() }
                            ]
                          }
                        : item
                    )
                  )
                }
                onToggleResolved={(threadId) =>
                  setThreads((prev) =>
                    prev.map((item) =>
                      item.id === threadId ? { ...item, resolved: !item.resolved } : item
                    )
                  )
                }
                onDeleteThread={(threadId) =>
                  setThreads((prev) => prev.filter((item) => item.id !== threadId))
                }
                onCopyOpenNotes={() => true}
              />
            ) : mode === 'critique' ? (
              <CritiqueTheaterPanel state={SAMPLE_CRITIQUE} />
            ) : (
              <ManualEditPanel
                selected={SAMPLE_SELECTED}
                effectiveStyles={styles}
                effectiveText={ctaText}
                hasElementEdits
                pendingEditCount={3}
                onChangeStyles={(patch) => setStyles((prev) => ({ ...prev, ...patch }))}
                onChangeText={setCtaText}
                onResetElement={() => {
                  setStyles(SAMPLE_SELECTED.styles)
                  setCtaText(SAMPLE_SELECTED.text)
                }}
                onResetAll={() => {
                  setStyles(SAMPLE_SELECTED.styles)
                  setCtaText(SAMPLE_SELECTED.text)
                }}
                onCopyCss={() => true}
                onCopyForAgent={() => true}
              />
            )}
          </aside>
        </div>
      </div>
    </div>
  )
}

export const editMode = defineFixture({
  width: 960,
  render: () => <StudioPreviewHarness initialMode="edit" />
})

export const commentsMode = defineFixture({
  width: 960,
  render: () => <StudioPreviewHarness initialMode="comment" />
})

export const critiqueMode = defineFixture({
  width: 960,
  render: () => <StudioPreviewHarness initialMode="critique" />
})
