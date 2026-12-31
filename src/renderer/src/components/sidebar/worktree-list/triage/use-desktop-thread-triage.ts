import { useCallback, useEffect, useSyncExternalStore } from 'react'
import { getShortcutPlatform } from '@/lib/keyboard/shortcut-platform'
import { isEditableTarget } from '@/lib/text-input/focus/editable-target'
import { desktopThreadTriageStore, type DesktopTriageSnapshot } from '../desktop-thread-triage'

const TERMINAL_OR_EDITOR_UNDO_SELECTOR = '.xterm-helper-textarea, .monaco-editor'

export function isTriageUndoShortcutTargetBlocked(target: EventTarget | null): boolean {
  if (isEditableTarget(target)) {
    return true
  }
  return target instanceof Element && target.closest(TERMINAL_OR_EDITOR_UNDO_SELECTOR) !== null
}

export function isTriageUndoShortcutEvent(
  event: Pick<
    KeyboardEvent,
    | 'altKey'
    | 'ctrlKey'
    | 'defaultPrevented'
    | 'isComposing'
    | 'key'
    | 'metaKey'
    | 'shiftKey'
    | 'target'
  >,
  platform = getShortcutPlatform()
): boolean {
  if (event.defaultPrevented || event.isComposing || event.shiftKey || event.altKey) {
    return false
  }
  const hasPrimaryModifier =
    platform === 'darwin' ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
  if (!hasPrimaryModifier || event.key.toLowerCase() !== 'z') {
    return false
  }
  return !isTriageUndoShortcutTargetBlocked(event.target)
}

export function useDesktopThreadTriage(): {
  readonly snapshot: DesktopTriageSnapshot
  readonly settle: (id: string, label?: string) => boolean
  readonly restore: (id: string) => boolean
  readonly undo: () => string | null
  readonly dismissUndo: () => void
} {
  const snapshot = useSyncExternalStore(
    desktopThreadTriageStore.subscribe,
    desktopThreadTriageStore.getSnapshot
  )

  const settle = useCallback(
    (id: string, label?: string) => desktopThreadTriageStore.settle(id, label),
    []
  )
  const restore = useCallback((id: string) => desktopThreadTriageStore.restore(id), [])
  const undo = useCallback(() => desktopThreadTriageStore.undo(), [])
  const dismissUndo = useCallback(() => desktopThreadTriageStore.dismissUndo(), [])

  const hasUndo = snapshot.undoEntry !== null
  useEffect(() => {
    if (!hasUndo) {
      return
    }
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!isTriageUndoShortcutEvent(event)) {
        return
      }
      if (desktopThreadTriageStore.undo() !== null) {
        event.preventDefault()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [hasUndo])

  return { snapshot, settle, restore, undo, dismissUndo }
}
