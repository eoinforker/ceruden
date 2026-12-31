import { toast } from 'sonner'
import { translate } from '@/i18n/i18n'
import { INLINE_ACTION_CLASS_NAMES } from '@/components/ui/sonner'
import type { HtmlTextRefusal } from '../../../../../shared/document-preview/text-edit/html-text-edit'

export type DocPreviewTextEditProblem =
  | HtmlTextRefusal
  | 'unsaved-in-editor'
  | 'changed-on-disk'
  | 'undo-changed-on-disk'
  | 'not-utf8'
  | 'unreadable'
  | 'failed'

function problemMessage(problem: DocPreviewTextEditProblem, fileName: string): string {
  const value0 = { value0: fileName }
  switch (problem) {
    case 'not-found':
      return translate(
        'browser.docTextEdit.notFound',
        "This text isn't written in {{value0}}, so it can't be changed here. A script may add it.",
        value0
      )
    case 'ambiguous':
      return translate(
        'browser.docTextEdit.ambiguous',
        "This text appears more than once and its place in {{value0}} isn't certain. Change it in the source file.",
        value0
      )
    case 'unsaved-in-editor':
      return translate(
        'browser.docTextEdit.unsavedInEditor',
        '{{value0}} has unsaved changes in the editor. Save them first, then try again.',
        value0
      )
    case 'changed-on-disk':
      return translate(
        'browser.docTextEdit.changedOnDisk',
        "{{value0}} changed on disk, so your edit wasn't saved. Reload to see the latest version.",
        value0
      )
    case 'undo-changed-on-disk':
      return translate(
        'browser.docTextEdit.undoChangedOnDisk',
        "{{value0}} changed on disk since your edit, so it wasn't undone.",
        value0
      )
    case 'not-utf8':
      return translate(
        'browser.docTextEdit.notUtf8',
        "{{value0}} isn't UTF-8 text, so it can't be changed here.",
        value0
      )
    case 'unreadable':
      return translate(
        'browser.docTextEdit.unreadable',
        "Couldn't read {{value0}}, so its text can't be changed here.",
        value0
      )
    case 'failed':
      return translate(
        'browser.docTextEdit.failed',
        "Couldn't save {{value0}}. The text is back to what it was.",
        value0
      )
  }
}

/** One toast per preview: a newer result replaces the last, so its Undo is always the latest edit. */
export function createDocPreviewTextEditToasts(args: {
  toastId: string
  fileName: string
  onUndo: () => void
  onReload: () => void
  onOpenSource: () => void
}): {
  saved: () => void
  undone: () => void
  problem: (problem: DocPreviewTextEditProblem) => void
} {
  const { toastId: id, fileName, onUndo, onReload, onOpenSource } = args
  const reload = {
    label: translate('browser.docTextEdit.reload', 'Reload'),
    onClick: onReload
  }
  const openSource = {
    label: translate('browser.docTextEdit.openSource', 'Open source'),
    onClick: onOpenSource
  }
  return {
    saved: () =>
      void toast.success(
        translate('browser.docTextEdit.saved', 'Saved to {{value0}}', { value0: fileName }),
        {
          id,
          classNames: INLINE_ACTION_CLASS_NAMES,
          action: { label: translate('browser.docTextEdit.undo', 'Undo'), onClick: onUndo }
        }
      ),
    undone: () =>
      void toast.success(translate('browser.docTextEdit.undone', 'Change undone'), {
        id,
        action: undefined
      }),
    problem: (problem) =>
      void toast.error(problemMessage(problem, fileName), {
        id,
        action:
          problem === 'changed-on-disk' || problem === 'undo-changed-on-disk'
            ? reload
            : problem === 'ambiguous' || problem === 'unsaved-in-editor'
              ? openSource
              : undefined
      })
  }
}
