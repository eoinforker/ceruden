import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { BrowserGrabPayload } from '../../../../../shared/browser/element-grab/browser-grab-types'
import type { PageRecordingEntry } from '../../../../../shared/browser/page-recording/page-recording-timeline'
import type { PageRecordingFrame } from '../../../../../shared/browser/page-recording/page-recording-types'
import { publishDictationMeter } from '../../dictation/dictation-meter-store'
import { Radio } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { ShowAndTellLive } from './LiveSendStatus'
import { ShowAndTellCardView } from './ShowAndTellCardView'
import type { PageRecordingController } from './use-page-recording'

function shopFrame(point: PageRecordingFrame['point']): PageRecordingFrame {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800"><rect width="1280" height="800" fill="#fff"/><rect width="1280" height="72" fill="#f1f1ef"/><rect x="80" y="140" width="420" height="44" fill="#222"/><rect x="80" y="230" width="700" height="90" fill="#e8e8e5"/><rect x="80" y="340" width="700" height="90" fill="#e8e8e5"/><rect x="860" y="230" width="340" height="280" fill="#f1f1ef"/><rect x="890" y="430" width="280" height="52" rx="8" fill="#222"/></svg>`
  return {
    dataUrl: `data:image/svg+xml,${encodeURIComponent(svg)}`,
    width: 1280,
    height: 800,
    point
  }
}

function payload(tagName: string, accessibleName: string): BrowserGrabPayload {
  return {
    page: {
      sanitizedUrl: 'http://localhost:3000/basket',
      title: 'Basket',
      viewportWidth: 1280,
      viewportHeight: 800,
      scrollX: 0,
      scrollY: 0,
      devicePixelRatio: 1,
      capturedAt: '2026-01-01T00:00:00.000Z'
    },
    target: {
      tagName,
      selector: tagName,
      elementPath: '',
      fullPath: '',
      cssClasses: '',
      nearbyElements: [],
      selectedText: null,
      isFixed: false,
      reactComponents: null,
      sourceFile: null,
      textSnippet: accessibleName,
      htmlSnippet: '',
      attributes: {},
      accessibility: {
        role: null,
        accessibleName,
        ariaLabel: null,
        ariaLabelledBy: null
      },
      rectViewport: { x: 0, y: 0, width: 1, height: 1 },
      rectPage: { x: 0, y: 0, width: 1, height: 1 },
      computedStyles: {
        display: '',
        position: '',
        width: '',
        height: '',
        margin: '',
        padding: '',
        color: '',
        backgroundColor: '',
        border: '',
        borderRadius: '',
        fontFamily: '',
        fontSize: '',
        fontWeight: '',
        lineHeight: '',
        textAlign: '',
        zIndex: ''
      }
    },
    nearbyText: [],
    ancestorPath: [],
    screenshot: null
  }
}

const ENTRIES: PageRecordingEntry[] = [
  {
    id: 'a',
    at: 1200,
    kind: 'phrase',
    text: 'So on the basket page, when I change the quantity to two'
  },
  {
    id: 'b',
    at: 4100,
    kind: 'click',
    payload: payload('button', 'Increase quantity'),
    frame: shopFrame({ x: 0.58, y: 0.34 })
  },
  { id: 'c', at: 6300, kind: 'phrase', text: "the total doesn't move until I press check out." },
  {
    id: 'd',
    at: 9800,
    kind: 'click',
    payload: payload('button', 'Check out'),
    frame: shopFrame({ x: 0.8, y: 0.57 })
  },
  { id: 'e', at: 12400, kind: 'click', payload: null, frame: null }
]

const noop = (): void => {}

function card(
  state: Partial<PageRecordingController>,
  live: Partial<ShowAndTellLive> = {}
): React.JSX.Element {
  return (
    <div className="relative h-[28rem] bg-muted">
      <ShowAndTellCardView
        recording={{
          phase: 'recording',
          voice: 'listening',
          startedAt: Date.now() - 14_000,
          durationMs: 14_000,
          entries: ENTRIES,
          note: '',
          setNote: noop,
          endFrame: null,
          stop: noop,
          resumeVoice: noop,
          editPhrase: noop,
          removeEntry: noop,
          removeEndFrame: noop,
          live: {
            speaking: () => false,
            collectSpoken: noop,
            unlisted: (text) => text,
            snapshot: async () => null
          },
          ...state
        }}
        live={{
          agent: null,
          state: 'off',
          sentIds: new Set(),
          unconfirmed: false,
          onStop: noop,
          menu: (
            <Button size="xs" variant="ghost">
              <Radio className="size-3.5" />
              Send live
            </Button>
          ),
          ...live
        }}
        send={{ open: false, preparing: false, onOpenChange: noop, menu: null }}
        onClose={noop}
      />
    </div>
  )
}

export const recording = defineFixture({
  width: 420,
  store: { liveText: { committed: '', tentative: 'and then it jumps', speechPending: true } },
  setup: () => publishDictationMeter({ level: 0.6, isSpeaking: true, isClipping: false }),
  render: () => card({})
})
export const live = defineFixture({
  width: 420,
  store: { liveText: { committed: '', tentative: 'and then it jumps', speechPending: true } },
  setup: () => publishDictationMeter({ level: 0.6, isSpeaking: true, isClipping: false }),
  render: () => card({}, { agent: 'Claude', state: 'on', sentIds: new Set(['a', 'b', 'c']) })
})
export const liveWaiting = defineFixture({
  width: 420,
  render: () => card({}, { agent: 'Claude', state: 'waiting', sentIds: new Set(['a', 'b']) })
})
export const liveNeedsAnswer = defineFixture({
  width: 420,
  render: () => card({}, { agent: 'Claude', state: 'needs-answer', sentIds: new Set(['a', 'b']) })
})
export const liveDone = defineFixture({
  width: 420,
  render: () =>
    card(
      { phase: 'review', endFrame: shopFrame(null) },
      { agent: 'Claude', state: 'on', sentIds: new Set(['a', 'b', 'c', 'd', 'e']) }
    )
})
export const starting = defineFixture({
  width: 420,
  render: () => card({ entries: [], voice: 'off' })
})
export const review = defineFixture({
  width: 420,
  render: () => card({ phase: 'review', endFrame: shopFrame(null) })
})
export const failed = defineFixture({
  width: 420,
  render: () => card({ phase: 'failed', entries: [] })
})
