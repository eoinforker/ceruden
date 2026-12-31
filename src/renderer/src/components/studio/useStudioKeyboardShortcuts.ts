import { useCallback, useEffect } from 'react'
import { layoutLetterFromKeyEvent } from '../../../../shared/keybindings/layout-letter'
import type { StudioToolMode } from '../../../../shared/studio'
import { addAppKeyListener, removeAppKeyListener } from '@/lib/keyboard/app-keyboard-router'
import { eventTargetInAnnotateEscapeOverlay } from '../browser-pane/annotate/palette/annotate-esc-ownership'
import { isEditableKeyboardTarget } from '../browser-pane/host-guest/input/browser-keyboard'
import { useGuestEscape } from '../browser-pane/host-guest/input/use-guest-escape'

export type StudioShortcutAction =
  | 'undo'
  | 'redo'
  | 'cancel-draft'
  | 'clear-selection'
  | 'exit-comment'
  | 'close'

export type StudioShortcutInput = {
  key: string
  letter: string | null
  metaKey: boolean
  ctrlKey: boolean
  shiftKey: boolean
  altKey: boolean
  isMac: boolean
  defaultPrevented: boolean
  isComposing: boolean
  confirmOpen: boolean
  inEscapeOverlay: boolean
  isEditable: boolean
  inStudio: boolean
  belongsToOtherPage: boolean
  inOwnedScope: boolean
  canUndo: boolean
  canRedo: boolean
  hasDraftAnchor: boolean
  hasSelection: boolean
  mode: StudioToolMode
}

export function resolveStudioEscapeAction({
  hasDraftAnchor,
  hasSelection,
  mode
}: {
  hasDraftAnchor: boolean
  hasSelection: boolean
  mode: StudioToolMode
}): 'cancel-draft' | 'clear-selection' | 'exit-comment' | 'close' {
  if (hasDraftAnchor) {
    return 'cancel-draft'
  }
  if (mode === 'comment') {
    return 'exit-comment'
  }
  if (hasSelection) {
    return 'clear-selection'
  }
  return 'close'
}

export function resolveStudioShortcutAction(
  input: StudioShortcutInput
): StudioShortcutAction | null {
  if (
    input.defaultPrevented ||
    input.isComposing ||
    input.confirmOpen ||
    input.inEscapeOverlay ||
    input.belongsToOtherPage
  ) {
    return null
  }
  if (input.key === 'Escape') {
    if (input.isEditable && !(input.inStudio && input.hasDraftAnchor)) {
      return null
    }
    return resolveStudioEscapeAction(input)
  }
  const primaryMod = input.isMac ? input.metaKey && !input.ctrlKey : input.ctrlKey && !input.metaKey
  if (!primaryMod || input.altKey || input.isEditable || !input.inOwnedScope) {
    return null
  }
  if (input.letter !== 'z') {
    return null
  }
  if (input.shiftKey) {
    return input.canRedo ? 'redo' : null
  }
  return input.canUndo ? 'undo' : null
}

function inspectTargetScope(
  target: EventTarget | null,
  browserPageId: string
): { inStudio: boolean; belongsToOtherPage: boolean; inOwnedScope: boolean } {
  if (
    !(target instanceof Element) ||
    target === document.body ||
    target === document.documentElement
  ) {
    return { inStudio: false, belongsToOtherPage: false, inOwnedScope: true }
  }
  if (target.closest('.xterm')) {
    return { inStudio: false, belongsToOtherPage: true, inOwnedScope: false }
  }
  const studioHost = target.closest('[data-ceruden-studio-page]')
  const studioPageId = studioHost?.getAttribute('data-ceruden-studio-page') ?? null
  if (studioPageId !== null) {
    const owned = studioPageId === browserPageId
    return { inStudio: owned, belongsToOtherPage: !owned, inOwnedScope: owned }
  }
  const paneHost = target.closest('[data-browser-page-pane-id]')
  const panePageId = paneHost?.getAttribute('data-browser-page-pane-id') ?? null
  if (panePageId !== null) {
    const owned = panePageId === browserPageId
    return { inStudio: false, belongsToOtherPage: !owned, inOwnedScope: owned }
  }
  return { inStudio: false, belongsToOtherPage: false, inOwnedScope: false }
}

export function useStudioKeyboardShortcuts({
  enabled,
  browserPageId,
  confirmOpen,
  mode,
  canUndo,
  canRedo,
  hasDraftAnchor,
  hasSelection,
  onUndo,
  onRedo,
  onCancelDraft,
  onClearSelection,
  onExitComment,
  onRequestClose
}: {
  enabled: boolean
  browserPageId: string
  confirmOpen: boolean
  mode: StudioToolMode
  canUndo: boolean
  canRedo: boolean
  hasDraftAnchor: boolean
  hasSelection: boolean
  onUndo: () => void
  onRedo: () => void
  onCancelDraft: () => void
  onClearSelection: () => void
  onExitComment: () => void
  onRequestClose: () => void
}): void {
  const runAction = useCallback(
    (action: StudioShortcutAction) => {
      switch (action) {
        case 'undo':
          onUndo()
          return
        case 'redo':
          onRedo()
          return
        case 'cancel-draft':
          onCancelDraft()
          return
        case 'clear-selection':
          onClearSelection()
          return
        case 'exit-comment':
          onExitComment()
          return
        case 'close':
          onRequestClose()
      }
    },
    [onCancelDraft, onClearSelection, onExitComment, onRedo, onRequestClose, onUndo]
  )

  const handleGuestEscape = useCallback(() => {
    if (confirmOpen) {
      return
    }
    runAction(resolveStudioEscapeAction({ hasDraftAnchor, hasSelection, mode }))
  }, [confirmOpen, hasDraftAnchor, hasSelection, mode, runAction])

  const canListenGuestEscape =
    enabled &&
    !confirmOpen &&
    Boolean(browserPageId) &&
    typeof window !== 'undefined' &&
    typeof window.api?.browser?.onGuestEscape === 'function'
  useGuestEscape(browserPageId, canListenGuestEscape, handleGuestEscape)

  useEffect(() => {
    if (!enabled) {
      return
    }
    const isMac = typeof navigator !== 'undefined' && navigator.userAgent.includes('Mac')
    const onKeyDown = (event: KeyboardEvent): void => {
      const scope = inspectTargetScope(event.target, browserPageId)
      const action = resolveStudioShortcutAction({
        key: event.key,
        letter: layoutLetterFromKeyEvent(event),
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        isMac,
        defaultPrevented: event.defaultPrevented,
        isComposing: event.isComposing || event.keyCode === 229,
        confirmOpen,
        inEscapeOverlay: eventTargetInAnnotateEscapeOverlay(event.target),
        isEditable: isEditableKeyboardTarget(event.target),
        ...scope,
        canUndo,
        canRedo,
        hasDraftAnchor,
        hasSelection,
        mode
      })
      if (!action) {
        return
      }
      event.preventDefault()
      event.stopPropagation()
      runAction(action)
    }
    addAppKeyListener('keydown', onKeyDown)
    return () => removeAppKeyListener('keydown', onKeyDown)
  }, [
    browserPageId,
    canRedo,
    canUndo,
    confirmOpen,
    enabled,
    hasDraftAnchor,
    hasSelection,
    mode,
    runAction
  ])
}
