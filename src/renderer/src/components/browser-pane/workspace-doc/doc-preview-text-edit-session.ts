import {
  applyHtmlTextSplice,
  invertHtmlTextSplice,
  locateHtmlText,
  planHtmlTextEdit,
  type HtmlTextSplice,
  type HtmlTextTarget
} from '../../../../../shared/document-preview/text-edit/html-text-edit'
import { getDiskBaselineSignature } from '../../../../../shared/file-write/disk-baseline-signature'
import type { FileWriteResult } from '../../../../../shared/file-write/file-write-disk-precondition'
import { runtimeEnvironmentIdOrLocalUnlessTwin } from '@/lib/workspace/ownership/worktree-runtime-owner'
import { decodeHtmlTextCharacterReferences } from '@/components/editor/markdown/source-scanning/html-character-reference-decoder'
import { isEditorModelDirty } from '@/components/editor/save/queue/editor-save-disk-precondition'
import { writeRuntimeFile } from '@/runtime/files/mutations/runtime-file-mutation-client'
import { readWorktreeFileContent } from '@/runtime/files/reads/runtime-file-read-client'
import type { RuntimeFileOperationArgs } from '@/runtime/files/runtime-file-client-types'
import { buildWorkspaceFileContextForFile } from '@/runtime/files/workspace-file-host-routing'
import { useAppStore } from '@/store'
import { normalizeRuntimePathForComparison } from '../../../../../shared/file-access/cross-platform-path'
import type { DocPreviewDocument } from './doc-preview-document-actions'
import type { DocPreviewTextEditProblem } from './doc-preview-text-edit-toasts'

const MAX_UNDO_STEPS = 200

class UnsavedInEditorError extends Error {}

function fileContext(document: DocPreviewDocument): RuntimeFileOperationArgs {
  const state = useAppStore.getState()
  const context = buildWorkspaceFileContextForFile(
    document.worktreeId,
    state.getKnownWorktreeById(document.worktreeId)?.path ?? '',
    document.filePath,
    runtimeEnvironmentIdOrLocalUnlessTwin(state, document.worktreeId) ??
      document.runtimeEnvironmentId
  )
  return document.externalSshTargetId
    ? { ...context, expectedExternalSshTargetId: document.externalSshTargetId }
    : context
}

/** Any open tab of this file counts; a false match on another host only asks for a save first. */
function hasUnsavedEditorChanges(document: DocPreviewDocument): boolean {
  const state = useAppStore.getState()
  const path = normalizeRuntimePathForComparison(document.filePath)
  return state.openFiles.some(
    (file) =>
      normalizeRuntimePathForComparison(file.filePath) === path &&
      (isEditorModelDirty(state, file) || state.editorDrafts[file.id] !== undefined)
  )
}

/**
 * The file side of typing into a preview: what the source held when last read or written, and
 * the way back from each edit. Every write names that content, so a file changed meanwhile is refused.
 */
export class DocPreviewTextEditSession {
  private source: string | null = null
  private undoSteps: { id: string; splice: HtmlTextSplice }[] = []

  constructor(private readonly document: DocPreviewDocument) {}

  /** Reads the source the page was just loaded from; older edits stay undoable only if it still matches. */
  async load(): Promise<DocPreviewTextEditProblem | null> {
    const previous = this.source
    this.source = null
    try {
      const file = await readWorktreeFileContent(fileContext(this.document), this.document.filePath)
      if (file.isBinary) {
        return 'unreadable'
      }
      if (file.content.includes('\uFFFD')) {
        return 'not-utf8'
      }
      this.source = file.content
      if (file.content !== previous) {
        this.undoSteps = []
      }
      return null
    } catch {
      return 'unreadable'
    }
  }

  /** Why this text can't be edited, asked before the reader has typed anything. */
  check(target: HtmlTextTarget): DocPreviewTextEditProblem | null {
    if (this.source === null) {
      return 'unreadable'
    }
    if (hasUnsavedEditorChanges(this.document)) {
      return 'unsaved-in-editor'
    }
    const located = locateHtmlText(this.source, target, decodeHtmlTextCharacterReferences)
    return located.ok ? null : located.reason
  }

  async save(edit: {
    id: string
    target: HtmlTextTarget
    newText: string
    keepSpaces: boolean
  }): Promise<DocPreviewTextEditProblem | null> {
    if (this.source === null) {
      return 'unreadable'
    }
    const plan = planHtmlTextEdit({
      source: this.source,
      target: edit.target,
      newText: edit.newText,
      keepSpaces: edit.keepSpaces,
      decode: decodeHtmlTextCharacterReferences
    })
    if (!plan.ok) {
      return plan.reason
    }
    const problem = await this.write(plan.splice)
    if (!problem) {
      this.undoSteps = [...this.undoSteps, { id: edit.id, splice: plan.splice }].slice(
        -MAX_UNDO_STEPS
      )
    }
    return problem
  }

  /** Reverses the latest edit; `id` names it for the page, null when there is nothing to undo. */
  async undo(): Promise<{ id: string | null; problem: DocPreviewTextEditProblem | null }> {
    const step = this.undoSteps.at(-1)
    if (!step) {
      return { id: null, problem: null }
    }
    const problem = await this.write(invertHtmlTextSplice(step.splice))
    if (!problem) {
      this.undoSteps.pop()
    }
    return {
      id: step.id,
      problem: problem === 'changed-on-disk' ? 'undo-changed-on-disk' : problem
    }
  }

  private async write(splice: HtmlTextSplice): Promise<DocPreviewTextEditProblem | null> {
    const next = this.source === null ? null : applyHtmlTextSplice(this.source, splice)
    if (this.source === null || next === null) {
      return 'changed-on-disk'
    }
    let result: FileWriteResult
    try {
      result = await writeRuntimeFile(
        fileContext(this.document),
        this.document.filePath,
        next,
        undefined,
        { expectedSignature: getDiskBaselineSignature(this.source), requireLosslessUtf8: true },
        () => {
          if (hasUnsavedEditorChanges(this.document)) {
            throw new UnsavedInEditorError()
          }
        }
      )
    } catch (error) {
      return error instanceof UnsavedInEditorError ? 'unsaved-in-editor' : 'failed'
    }
    if (!result.ok) {
      return result.diskConflict === 'not-utf8' ? 'not-utf8' : 'changed-on-disk'
    }
    this.source = next
    return null
  }
}
