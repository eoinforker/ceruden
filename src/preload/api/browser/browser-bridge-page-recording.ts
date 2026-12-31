import { ipcRenderer } from 'electron'
import { subscribeToIpc } from '../subscribe-to-ipc'
import type { PageRecordingEvent } from '../../../shared/browser/page-recording/page-recording-types'
import type { BrowserPageRecordingApi } from './browser-page-recording-api'

export const browserPageRecordingApi = {
  startPageRecording: (args) => ipcRenderer.invoke('browser:startPageRecording', args),
  snapshotPageRecording: (args) => ipcRenderer.invoke('browser:snapshotPageRecording', args),
  stopPageRecording: (args) => ipcRenderer.invoke('browser:stopPageRecording', args),
  onPageRecording: (callback): (() => void) => {
    const listener = (_event: Electron.IpcRendererEvent, data: PageRecordingEvent): void =>
      callback(data)
    return subscribeToIpc('browser:pageRecording', listener)
  }
} satisfies BrowserPageRecordingApi
