import { getConnectionId } from '@/lib/workspace/ownership/connection-context'
import { useAppStore } from '@/store/index'
import { captureMarkupBaseImage } from '../browser-pane/annotate/capture/markup-base-image'
import { drawNativeChatNotesImage } from '../native-chat/media/notes/native-chat-media-notes-draw'
import { resolveTerminalPasteRuntimeEnvironmentId } from '../terminal-pane/input/paste/terminal-paste-runtime'

export async function copyStudioText(text: string): Promise<boolean> {
  if (!text) {
    return false
  }
  const writeNative = typeof window !== 'undefined' ? window.api?.ui?.writeClipboardText : undefined
  if (typeof writeNative === 'function') {
    try {
      await writeNative(text)
      return true
    } catch {
      return false
    }
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    return false
  }
  return false
}

function loadDataUrlImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('studio: failed to decode captured screenshot'))
    image.src = dataUrl
  })
}

/** Save a PNG where the workspace's agent can open it, on this computer or the remote one. */
export async function saveStudioPng(
  blob: Blob,
  worktreeId: string,
  fileName: string
): Promise<string | null> {
  try {
    return await window.api.ui.saveClipboardImageAsTempFile({
      png: new Uint8Array(await blob.arrayBuffer()),
      fileName,
      connectionId: getConnectionId(worktreeId) ?? null,
      runtimeEnvironmentId: resolveTerminalPasteRuntimeEnvironmentId(
        useAppStore.getState(),
        worktreeId,
        null
      )
    })
  } catch {
    return null
  }
}

/** Capture the guest webview as a bounded PNG temp file without overwriting the user's clipboard. */
export async function captureAndSaveStudioScreenshot({
  webview,
  worktreeId,
  fileName
}: {
  webview: Electron.WebviewTag | null
  worktreeId: string
  fileName: string
}): Promise<string | null> {
  if (!webview || typeof webview.capturePage !== 'function') {
    return null
  }
  try {
    const base = await captureMarkupBaseImage({ kind: 'webview', webview })
    const image = await loadDataUrlImage(base.dataUrl)
    const blob = await drawNativeChatNotesImage(
      image,
      { width: base.width, height: base.height },
      []
    )
    return await saveStudioPng(blob, worktreeId, fileName)
  } catch {
    return null
  }
}
