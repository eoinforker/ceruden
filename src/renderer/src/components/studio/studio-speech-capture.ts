import {
  recordPointerSample,
  recordTranscriptSegment,
  startSession,
  stopSession,
  type MotionCaptureSession,
  type PointerEventKind
} from '../../../../shared/studio'

type SpeechRecognitionLike = {
  continuous: boolean
  interimResults: boolean
  lang: string
  onresult:
    | ((ev: { results: ArrayLike<{ isFinal: boolean; 0?: { transcript?: string } }> }) => void)
    | null
  onerror: (() => void) | null
  start: () => void
  stop: () => void
}

type SpeechWindow = {
  SpeechRecognition?: new () => SpeechRecognitionLike
  webkitSpeechRecognition?: new () => SpeechRecognitionLike
}

export type StudioSpeechController = {
  stop: () => void
}

export type MotionReducerAction =
  | { type: 'start'; pageUrl: string; width: number; height: number; now: number }
  | { type: 'stop'; now: number }
  | {
      type: 'sample'
      x: number
      y: number
      selector: string
      label?: string
      kind: PointerEventKind
      now: number
    }
  | { type: 'transcript'; pageUrl: string; text: string; now: number }

/** Pure reducer over MotionCaptureSession state transitions. */
export function motionSessionReducer(
  state: MotionCaptureSession | null,
  action: MotionReducerAction
): MotionCaptureSession | null {
  switch (action.type) {
    case 'start':
      return startSession({
        pageUrl: action.pageUrl,
        viewportWidth: action.width,
        viewportHeight: action.height,
        startedAt: action.now
      })
    case 'stop':
      return state ? stopSession(state, action.now) : state
    case 'sample':
      return state
        ? recordPointerSample(state, {
            x: action.x,
            y: action.y,
            selector: action.selector,
            label: action.label,
            kind: action.kind,
            timestamp: action.now
          })
        : state
    case 'transcript': {
      const base = state ?? startSession({ pageUrl: action.pageUrl, startedAt: action.now })
      return recordTranscriptSegment(base, { text: action.text, timestamp: action.now })
    }
  }
}

/** Start browser Web Speech transcription if supported, returning null when unavailable. */
export function startStudioSpeechCapture(handlers: {
  onTranscript: (text: string) => void
  onError: () => void
}): StudioSpeechController | null {
  if (typeof window === 'undefined') {
    return null
  }
  const speechWin = window as SpeechWindow
  const Ctor = speechWin.SpeechRecognition ?? speechWin.webkitSpeechRecognition
  if (!Ctor) {
    return null
  }
  try {
    const rec = new Ctor()
    rec.continuous = true
    rec.interimResults = false
    rec.lang = 'en-US'
    rec.onresult = (ev) => {
      const last = Array.from(ev.results).at(-1)
      const text = last?.[0]?.transcript?.trim()
      if (last?.isFinal && text) {
        handlers.onTranscript(text)
      }
    }
    rec.onerror = handlers.onError
    rec.start()
    return {
      stop: () => {
        try {
          rec.stop()
        } catch {
          // Ignore teardown errors when speech engine already stopped.
        }
      }
    }
  } catch {
    return null
  }
}
