import type {
  AttachmentInsertion,
  NativeChatComposerInput
} from '../../composer/editor/native-chat-composer-input'
import { hasWorkspaceFileDragType } from '@/lib/files/drop/workspace-file-drag'
import { hasNativeFileDragTypes } from '../../../../../../shared/file-import/native-file-drop'
import {
  type DroppedPathConsumer,
  OS_FILE_DROP_OWNER_ATTRIBUTE
} from '../../../../../../shared/file-import/native-file-drop-preparation'
import type { NativeChatResolvedPathSink } from './use-native-chat-workspace-file-drop'

/** Workspace files use composer handlers; OS files use the pane’s native file owner. */
export type NativeChatPaneDragKind = 'os' | 'workspace'

export type NativeChatPaneDragEvent = {
  currentTarget: { contains: (node: Node | null) => boolean }
  target?: EventTarget | null
  dataTransfer: Pick<DataTransfer, 'types'>
  relatedTarget: EventTarget | null
}

export type CapturedNativeChatDrop = ((paths: string[]) => Promise<void>) & {
  insertion?: AttachmentInsertion
  preparationConsumer?: DroppedPathConsumer
}

export type NativeChatPaneDropClaim = {
  focusScopeKey?: string
  destinationKey: string
  captureExternalDrop: () => CapturedNativeChatDrop
  /** A guarded composer refuses the drop, so the pane must not invite one. */
  disabled: boolean
  input?: () => NativeChatComposerInput | null
  onDragOverCapture: (event: React.DragEvent<HTMLDivElement>) => void
  onDropCapture: (
    event: React.DragEvent<HTMLDivElement>,
    attachTo?: NativeChatResolvedPathSink
  ) => void
}

const nestedWorkspaceDropSinks = new WeakMap<
  Element,
  { sink: NativeChatResolvedPathSink; hover?: (active: boolean) => void }
>()

export function nativeChatPaneDragKind(
  dataTransfer: Pick<DataTransfer, 'types'> | null
): NativeChatPaneDragKind | null {
  if (!dataTransfer) {
    return null
  }
  if (hasWorkspaceFileDragType(dataTransfer)) {
    return 'workspace'
  }
  return hasNativeFileDragTypes(dataTransfer.types) ? 'os' : null
}

/** Crossing child boundaries must not end pane hover state. */
export function movedWithinDropSurface(event: NativeChatPaneDragEvent): boolean {
  const enteredNode = event.relatedTarget
  return enteredNode instanceof Node && event.currentTarget.contains(enteredNode)
}

/** The text box under the pointer that can say where in its text a drop would go. */
export function inputUnderDrop(
  claim: NativeChatPaneDropClaim | null,
  target: EventTarget | null
): NativeChatComposerInput | null {
  const scope =
    target instanceof Element ? target.closest('[data-native-chat-composer-scope]') : null
  // Banners and queued messages can share the scope; a comment box is its own card.
  const card = scope?.querySelector('[data-native-chat-composer-card]') ?? scope
  return card?.contains(target instanceof Node ? target : null) && claim && !claim.disabled
    ? (claim.input?.() ?? null)
    : null
}

export function placeDropCaret(
  claim: NativeChatPaneDropClaim | null,
  target: EventTarget | null,
  x: number,
  y: number
): void {
  inputUnderDrop(claim, target)?.placeDropCaret?.(x, y)
}

function nestedOwner(event: NativeChatPaneDragEvent): Element | null {
  const owner =
    event.target instanceof Element
      ? event.target.closest(`[${OS_FILE_DROP_OWNER_ATTRIBUTE}]`)
      : null
  return owner !== event.currentTarget ? owner : null
}

function overNestedOwner(event: NativeChatPaneDragEvent): boolean {
  return nestedOwner(event) !== null
}

/** Preserve workspace-file provenance; OS drops use the nearest native owner. */
export function makeNativeChatPaneFileDropHandlers(host: {
  getClaim: (event: NativeChatPaneDragEvent) => NativeChatPaneDropClaim | null
  setDragActive: (active: boolean) => void
  aim: (event: React.DragEvent<HTMLDivElement>) => void
}): {
  onDragEnterCapture: (event: React.DragEvent<HTMLDivElement>) => void
  onDragLeaveCapture: (event: React.DragEvent<HTMLDivElement>) => void
  onDragOverCapture: (event: React.DragEvent<HTMLDivElement>) => void
  onDropCapture: (event: React.DragEvent<HTMLDivElement>) => void
} {
  let hoveredOwner: Element | null = null
  let hover: ((active: boolean) => void) | undefined
  const clearNestedHover = (): void => {
    hover?.(false)
    hoveredOwner = null
    hover = undefined
  }
  const updateNestedHover = (event: NativeChatPaneDragEvent): void => {
    const owner = nestedOwner(event)
    const next = owner ? nestedWorkspaceDropSinks.get(owner)?.hover : undefined
    if (next !== hover) {
      clearNestedHover()
    }
    hoveredOwner = owner
    hover = next
    const kind = nativeChatPaneDragKind(event.dataTransfer)
    const claim = host.getClaim(event)
    hover?.(kind === 'os' || (kind === 'workspace' && claim !== null && !claim.disabled))
  }
  const showsDropTarget = (event: NativeChatPaneDragEvent): boolean => {
    const kind = nativeChatPaneDragKind(event.dataTransfer)
    if (kind === null || overNestedOwner(event)) {
      return false
    }
    const claim = host.getClaim(event)
    return claim !== null && !claim.disabled
  }

  return {
    onDragEnterCapture(event) {
      updateNestedHover(event)
      if (showsDropTarget(event)) {
        host.setDragActive(true)
      }
    },
    onDragOverCapture(event) {
      updateNestedHover(event)
      if (showsDropTarget(event)) {
        host.setDragActive(true)
        host.aim(event)
      } else if (overNestedOwner(event)) {
        host.setDragActive(false)
      }
      if (nativeChatPaneDragKind(event.dataTransfer) === 'workspace') {
        host.getClaim(event)?.onDragOverCapture(event)
      }
    },
    onDragLeaveCapture(event) {
      if (!(event.relatedTarget instanceof Node) || !hoveredOwner?.contains(event.relatedTarget)) {
        clearNestedHover()
      }
      if (nativeChatPaneDragKind(event.dataTransfer) === null || movedWithinDropSurface(event)) {
        return
      }
      host.setDragActive(false)
    },
    onDropCapture(event) {
      clearNestedHover()
      host.setDragActive(false)
      if (nativeChatPaneDragKind(event.dataTransfer) === 'workspace') {
        const owner = nestedOwner(event)
        const claim = host.getClaim(event)
        if (claim && !claim.disabled && !owner) {
          placeDropCaret(claim, event.target, event.clientX, event.clientY)
        }
        claim?.onDropCapture(event, owner ? nestedWorkspaceDropSinks.get(owner)?.sink : undefined)
      }
    }
  }
}
