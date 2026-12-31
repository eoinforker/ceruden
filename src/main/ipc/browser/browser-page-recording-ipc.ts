import type { WebContents } from 'electron'
import type {
  PageRecordingArgs,
  PageRecordingEvent,
  PageRecordingFrame
} from '../../../shared/browser/page-recording/page-recording-types'
import { browserManager } from '../../browser/guest-lifecycle/manager/browser-manager'
import {
  startPageRecordingSession,
  type PageRecordingSession
} from '../../browser/page-recording/page-recording-session'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import { isTrustedBrowserRenderer } from './browser-renderer-trust'

type LiveRecording = { recordingId: string; session: PageRecordingSession; release: () => void }

const MAX_ID_LENGTH = 256
const recordings = new Map<string, LiveRecording>()

function readArgs(sender: WebContents, args: unknown): PageRecordingArgs | null {
  if (
    !isTrustedBrowserRenderer(sender) ||
    typeof args !== 'object' ||
    args === null ||
    !('browserPageId' in args) ||
    !('recordingId' in args)
  ) {
    return null
  }
  const { browserPageId, recordingId } = args
  return typeof browserPageId === 'string' &&
    browserPageId.length <= MAX_ID_LENGTH &&
    typeof recordingId === 'string' &&
    recordingId.length <= MAX_ID_LENGTH
    ? { browserPageId, recordingId }
    : null
}

function takeRecording(browserPageId: string, recordingId?: string): LiveRecording | null {
  const live = recordings.get(browserPageId)
  if (!live || (recordingId !== undefined && live.recordingId !== recordingId)) {
    return null
  }
  recordings.delete(browserPageId)
  live.release()
  return live
}

export function registerBrowserPageRecordingHandlers(ipc: IpcHandleRegistrar): void {
  ipc.handle('browser:startPageRecording', (event, args: unknown): boolean => {
    const { sender } = event
    const request = readArgs(sender, args)
    const guest = request && browserManager.getAuthorizedGuest(request.browserPageId, sender.id)
    if (!request || !guest) {
      return false
    }
    const { browserPageId, recordingId } = request
    takeRecording(browserPageId)?.session.dispose()
    const report = (message: PageRecordingEvent): void => {
      if (!sender.isDestroyed()) {
        sender.send('browser:pageRecording', message)
      }
    }
    const session = startPageRecordingSession(guest, {
      holdPaint: () => browserManager.holdPaintForCapture(guest.id),
      onClick: (click) => report({ recordingId, kind: 'click', click })
    })
    const abandon = (): void => takeRecording(browserPageId, recordingId)?.session.dispose()
    const onGuestGone = (): void => {
      abandon()
      report({ recordingId, kind: 'ended' })
    }
    // A reloaded window forgets its recording, so nothing may keep watching the page for it.
    const onRendererNavigation = (
      details: Electron.Event<Electron.WebContentsDidStartNavigationEventParams>
    ): void => {
      if (details.isMainFrame && !details.isSameDocument) {
        abandon()
      }
    }
    sender.on('did-start-navigation', onRendererNavigation)
    sender.once('destroyed', abandon)
    guest.once('destroyed', onGuestGone)
    recordings.set(browserPageId, {
      recordingId,
      session,
      release: () => {
        sender.off('did-start-navigation', onRendererNavigation)
        sender.off('destroyed', abandon)
        guest.off('destroyed', onGuestGone)
      }
    })
    return true
  })

  ipc.handle(
    'browser:snapshotPageRecording',
    async (event, args: unknown): Promise<PageRecordingFrame | null> => {
      const request = readArgs(event.sender, args)
      const live = request && recordings.get(request.browserPageId)
      return live?.recordingId === request?.recordingId ? (live?.session.snapshot() ?? null) : null
    }
  )

  ipc.handle(
    'browser:stopPageRecording',
    async (event, args: unknown): Promise<PageRecordingFrame | null> => {
      const request = readArgs(event.sender, args)
      const live = request && takeRecording(request.browserPageId, request.recordingId)
      return live ? live.session.finish() : null
    }
  )
}
