import { useMemo, type RefObject } from 'react'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { findKnownWorktreeById } from '@/store/slices/worktrees/listing/detected-worktree-meta'
import { getRelativePathInsideRoot } from '@/lib/path'
import type { BrowserPage } from '../../../../../shared/browser/workspaces/browser-workspace-types'
import type { BrowserAnnotateToolSwitch } from '../annotate/palette/browser-annotate-tool-types'
import {
  BROWSER_FILE_OWNER_FIELDS,
  canOpenBrowserFileInWorkspaceEditor
} from '../navigate/browser-file-editor-open'
import type { DocPreviewDocument } from './doc-preview-document-actions'
import type { DocPreviewTextEditControl } from './doc-preview-text-edit-control'
import { useDocPreviewTextEdit } from './use-doc-preview-text-edit'

/** Edit text for a workspace HTML file shown from this computer's disk, which is an ordinary page rather than a document preview. */
export function useLocalHtmlTextEdit(args: {
  webviewRef: RefObject<Electron.WebviewTag | null>
  browserTab: Pick<BrowserPage, 'id' | 'worktreeId' | 'loading' | 'loadError'>
  filePath: string | null
  toolSwitch: Pick<BrowserAnnotateToolSwitch, 'activeTool' | 'exit'>
  studioOpen: boolean
  documentGeneration: number
  reload: () => void
}): { control: DocPreviewTextEditControl | null; showHint: boolean } {
  const { webviewRef, browserTab, filePath, toolSwitch, studioOpen } = args
  const { worktreeId } = browserTab
  // Why the path check first: every other page skips the workspace-owner lookup on each store write.
  const relativePath = useAppStoreFields(BROWSER_FILE_OWNER_FIELDS, (state) =>
    filePath !== null && canOpenBrowserFileInWorkspaceEditor(state, worktreeId)
      ? getRelativePathInsideRoot(filePath, findKnownWorktreeById(state, worktreeId)?.path ?? null)
      : null
  )
  const document = useMemo<DocPreviewDocument>(
    () => ({
      filePath: filePath ?? '',
      relativePath: relativePath ?? '',
      worktreeId,
      runtimeEnvironmentId: null,
      externalSshTargetId: null
    }),
    [filePath, relativePath, worktreeId]
  )
  const ready = Boolean(relativePath) && !browserTab.loading && !browserTab.loadError
  const edit = useDocPreviewTextEdit({
    webviewRef,
    previewId: browserTab.id,
    document,
    ready,
    showsOwnFile: Boolean(relativePath),
    otherToolActive: toolSwitch.activeTool !== null || studioOpen,
    documentGeneration: args.documentGeneration,
    reload: args.reload
  })
  return {
    showHint: edit.showHint && ready,
    control: relativePath
      ? {
          active: edit.active,
          disabled: !ready || studioOpen,
          onToggle: () => {
            toolSwitch.exit()
            edit.toggle()
          }
        }
      : null
  }
}
