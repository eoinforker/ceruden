import type { RefObject } from 'react'
import { parseDocPreviewUrl } from '../../../../../shared/document-preview/doc-preview-scheme'
import { isShareableHtmlPath } from '@/components/editor/panel/editor-artifact-upload'
import type { DocPreviewGrantHandle } from '@/lib/browser/documents/doc-preview-grants'
import type { BrowserAnnotateToolSwitch } from '../annotate/palette/browser-annotate-tool-types'
import type { DocPreviewDocument } from './doc-preview-document-actions'
import type { DocPreviewTextEditControl } from './doc-preview-text-edit-control'
import { useDocPreviewTextEdit } from './use-doc-preview-text-edit'

/** The toolbar's Edit text toggle; `control` is null for a document with no HTML file of its own to write. */
export function useDocPreviewTextEditControl(args: {
  webviewRef: RefObject<Electron.WebviewTag | null>
  previewId: string
  document: DocPreviewDocument
  grant: DocPreviewGrantHandle | null
  currentUrl: string
  ready: boolean
  toolSwitch: BrowserAnnotateToolSwitch
  documentGeneration: number
  reload: () => void
}): { control: DocPreviewTextEditControl | null; showHint: boolean } {
  const { document, grant, currentUrl, ready, toolSwitch, ...rest } = args
  // A link can lead to a sibling page, whose text lives in another file.
  const showsOwnFile =
    currentUrl === '' ||
    parseDocPreviewUrl(currentUrl)?.relativePath ===
      parseDocPreviewUrl(grant?.url ?? '')?.relativePath
  const edit = useDocPreviewTextEdit({
    ...rest,
    document,
    ready,
    showsOwnFile,
    otherToolActive: toolSwitch.activeTool !== null
  })
  const editable =
    grant !== null &&
    grant.location.owner.fileAccess !== 'terminal-artifact' &&
    isShareableHtmlPath(document.filePath)
  return {
    showHint: edit.showHint && ready,
    control: editable
      ? {
          active: edit.active,
          disabled: !ready || !showsOwnFile,
          onToggle: () => {
            toolSwitch.exit()
            edit.toggle()
          }
        }
      : null
  }
}
