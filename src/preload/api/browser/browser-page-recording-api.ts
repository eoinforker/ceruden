import type {
  PageRecordingArgs,
  PageRecordingEvent,
  PageRecordingFrame
} from '../../../shared/browser/page-recording/page-recording-types'

/** Show and tell: reports the user's clicks on a page while the page keeps working. */
export type BrowserPageRecordingApi = {
  /** False when the page can't be recorded. */
  startPageRecording: (args: PageRecordingArgs) => Promise<boolean>
  /** The page right now, while it is being recorded. */
  snapshotPageRecording: (args: PageRecordingArgs) => Promise<PageRecordingFrame | null>
  /** Resolves with the page as it was left. */
  stopPageRecording: (args: PageRecordingArgs) => Promise<PageRecordingFrame | null>
  onPageRecording: (callback: (event: PageRecordingEvent) => void) => () => void
}
