import type { Editor } from '@tiptap/core'
import { TextSelection } from '@tiptap/pm/state'
import { mountedEditorView } from './native-chat-mounted-editor-view'

/** Where a file let go at a point would go in, in viewport pixels. */
export type NativeChatDropAim = { left: number; top: number; height: number }

function nearestPosition(editor: Editor, x: number, y: number): number | null {
  const view = mountedEditorView(editor)
  if (!view || !editor.isEditable) {
    return null
  }
  // Over the thumbnails, buttons or padding, the closest text takes it.
  const box = view.dom.getBoundingClientRect()
  const left = Math.min(Math.max(x, box.left + 1), box.right - 1)
  const top = Math.min(Math.max(y, box.top + 1), box.bottom - 1)
  const found = view.posAtCoords({ left, top })
  return found ? TextSelection.near(view.state.doc.resolve(found.pos)).from : null
}

export function aimNativeChatDrop(editor: Editor, x: number, y: number): NativeChatDropAim | null {
  const position = nearestPosition(editor, x, y)
  if (position === null) {
    return null
  }
  const { left, top, bottom } = editor.view.coordsAtPos(position)
  return { left, top, height: bottom - top }
}

/** The caret goes where the file was let go, and the file goes in at the caret. */
export function placeNativeChatDropCaret(editor: Editor, x: number, y: number): void {
  const position = nearestPosition(editor, x, y)
  if (position !== null) {
    editor.commands.setTextSelection(position)
  }
}
