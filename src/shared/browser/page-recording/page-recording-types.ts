import type { BrowserGrabPayload } from '../element-grab/browser-grab-types'

/** The page as it looked at one moment, scaled down to what an agent can read. */
export type PageRecordingFrame = {
  /** PNG data URL. */
  dataUrl: string
  width: number
  height: number
  /** Where the press landed, as fractions of the picture; null when no press took it. */
  point: { x: number; y: number } | null
}

export type PageRecordingClick = {
  /** Epoch ms of the press, before the page reacted to it. */
  at: number
  /** Null when the page couldn't describe what was under the pointer. */
  payload: BrowserGrabPayload | null
  frame: PageRecordingFrame | null
}

export type PageRecordingEvent = { recordingId: string } & (
  | { kind: 'click'; click: PageRecordingClick }
  /** The page went away, so nothing more can be recorded from it. */
  | { kind: 'ended' }
)

export type PageRecordingArgs = { browserPageId: string; recordingId: string }

export const PAGE_RECORDING_LIMITS = {
  durationMs: 10 * 60_000,
  clicks: 60,
  /** Clicks past this are still listed, without a picture. */
  frames: 24,
  frameMaxWidth: 1280
} as const
