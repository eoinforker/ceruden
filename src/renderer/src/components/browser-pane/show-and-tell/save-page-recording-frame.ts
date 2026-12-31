import { useAppStore } from '@/store'
import { getConnectionId } from '@/lib/workspace/ownership/connection-context'
import { resolveTerminalPasteRuntimeEnvironmentId } from '@/components/terminal-pane/input/paste/terminal-paste-runtime'
import type { PageRecordingFrame } from '../../../../../shared/browser/page-recording/page-recording-types'

/** Saves a picture where the workspace's agents run, and resolves with its path there. */
export async function savePageRecordingFrame(
  worktreeId: string,
  id: string,
  frame: PageRecordingFrame
): Promise<string> {
  const base64 = frame.dataUrl.slice(frame.dataUrl.indexOf(',') + 1)
  const path = await window.api.ui.saveClipboardImageAsTempFile({
    connectionId: getConnectionId(worktreeId) ?? null,
    runtimeEnvironmentId: resolveTerminalPasteRuntimeEnvironmentId(
      useAppStore.getState(),
      worktreeId,
      null
    ),
    png: Uint8Array.from(atob(base64), (char) => char.charCodeAt(0)),
    fileName: `show-and-tell-${id}.png`
  })
  if (!path) {
    throw new Error('The picture was empty')
  }
  return path
}
