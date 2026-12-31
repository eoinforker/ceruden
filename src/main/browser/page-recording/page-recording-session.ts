import type { NativeImage, WebContents } from 'electron'
import type { BrowserGrabPayload } from '../../../shared/browser/element-grab/browser-grab-types'
import {
  PAGE_RECORDING_LIMITS,
  type PageRecordingClick,
  type PageRecordingFrame
} from '../../../shared/browser/page-recording/page-recording-types'
import { isAgentInjectingInput } from '../cdp/input/agent-input-injection'
import { clampGrabPayloadWithSource } from '../element-grab/source-location/describe-element-source'
import { requestGrabExecution } from '../element-grab/grab-guest-execution'
import { grabGuestPointScript } from '../element-grab/grab-guest-point-script'
import { readbackThroughCaptureLane } from '../element-grab/grab-clean-page-capture'

const FRAME_DEADLINE_MS = 2_000

export type PageRecordingSession = {
  /** The page right now; null once the picture budget is spent. */
  snapshot: () => Promise<PageRecordingFrame | null>
  /** Ends the recording; resolves with the page as it was left. */
  finish: () => Promise<PageRecordingFrame | null>
  dispose: () => void
}

type Point = { x: number; y: number }

function toFrame(image: NativeImage): PageRecordingFrame | null {
  const size = image.getSize()
  if (image.isEmpty() || size.width <= 0 || size.height <= 0) {
    return null
  }
  const scaled =
    size.width > PAGE_RECORDING_LIMITS.frameMaxWidth
      ? image.resize({ width: PAGE_RECORDING_LIMITS.frameMaxWidth, quality: 'good' })
      : image
  return { dataUrl: scaled.toDataURL(), ...scaled.getSize(), point: null }
}

/** From the page's own size: the picture's pixels depend on the display's scale. */
function pointInPage(point: Point, payload: BrowserGrabPayload | null): Point | null {
  const { viewportWidth = 0, viewportHeight = 0 } = payload?.page ?? {}
  return viewportWidth > 0 && viewportHeight > 0
    ? { x: Math.min(1, point.x / viewportWidth), y: Math.min(1, point.y / viewportHeight) }
    : null
}

/** Reports the desktop user's clicks on a page while the page keeps working normally. */
export function startPageRecordingSession(
  guest: WebContents,
  {
    holdPaint,
    onClick
  }: { holdPaint: () => () => void; onClick: (click: PageRecordingClick) => void }
): PageRecordingSession {
  const controller = new AbortController()
  const { signal } = controller
  let clicks = 0
  let frames = 0

  const captureFrame = async (): Promise<PageRecordingFrame | null> => {
    try {
      const image = await readbackThroughCaptureLane(guest, signal, holdPaint(), FRAME_DEADLINE_MS)
      return image && toFrame(image)
    } catch {
      return null
    }
  }

  const describe = async (point: Point): Promise<BrowserGrabPayload | null> => {
    const result = await requestGrabExecution(guest, grabGuestPointScript(point.x, point.y), {
      loadedOnly: true,
      signal
    })
    return result.ok ? await clampGrabPayloadWithSource(guest, result.value) : null
  }

  const onMouse = (_event: Electron.Event, mouse: Electron.MouseInputEvent): void => {
    if (
      mouse.type !== 'mouseDown' ||
      mouse.button !== 'left' ||
      isAgentInjectingInput(guest) ||
      clicks >= PAGE_RECORDING_LIMITS.clicks
    ) {
      return
    }
    clicks += 1
    const at = Date.now()
    const zoom = guest.getZoomFactor()
    const point = { x: mouse.x / zoom, y: mouse.y / zoom }
    const withFrame = frames < PAGE_RECORDING_LIMITS.frames
    frames += withFrame ? 1 : 0
    void Promise.all([describe(point).catch(() => null), withFrame ? captureFrame() : null]).then(
      ([payload, frame]) =>
        onClick({
          at,
          payload,
          frame: frame && { ...frame, point: pointInPage(point, payload) }
        })
    )
  }

  const stopListening = (): void => {
    if (!guest.isDestroyed()) {
      guest.off('before-mouse-event', onMouse)
    }
  }
  guest.on('before-mouse-event', onMouse)

  return {
    snapshot: async () => {
      if (guest.isDestroyed() || frames >= PAGE_RECORDING_LIMITS.frames) {
        return null
      }
      frames += 1
      return captureFrame()
    },
    finish: async () => {
      stopListening()
      return guest.isDestroyed() ? null : captureFrame()
    },
    dispose: () => {
      stopListening()
      controller.abort()
    }
  }
}
