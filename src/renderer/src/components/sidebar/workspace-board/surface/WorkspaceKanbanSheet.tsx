import React from 'react'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { isWorkspaceBoardKeepOpenTarget } from './use-workspace-kanban-outside-dismiss'
import {
  STATUS_BAR_RESERVE_HEIGHT,
  WORKSPACE_TOP_CHROME_HEIGHT
} from '../../../../app-shell/chrome/workspace-chrome-metrics'
import { resolveSidebarDrawerLeftEdge } from '../../chrome/sidebar-drawer-left-edge'
import { useAppStoreFields } from '@/store/use-app-store-keys'
import { useAppStore } from '@/store/index'
import {
  selectAppRailWidth,
  selectSheetCoversPageHeader
} from '@/components/app-rail/app-rail-layout'
import { trackWorkspaceBoardBounds, workspaceBoardSheetWidth } from './workspace-board-sheet-bounds'

type WorkspaceKanbanSheetProps = {
  boardRef: React.RefObject<HTMLDivElement | null>
  children: React.ReactNode
  dragPreview: boolean
  leftSidebarStyle?: React.CSSProperties
  onOpenChange: (open: boolean) => void
  open: boolean
  preserveOpenForMenu: boolean
  sidebarOpen: boolean
  sidebarWidth: number
  statusBarVisible: boolean
}

export default function WorkspaceKanbanSheet({
  boardRef,
  children,
  dragPreview,
  leftSidebarStyle,
  onOpenChange,
  open,
  preserveOpenForMenu,
  sidebarOpen,
  sidebarWidth,
  statusBarVisible
}: WorkspaceKanbanSheetProps): React.JSX.Element {
  const railWidth = useAppStore(selectAppRailWidth)
  const coversPageHeader = useAppStoreFields(
    ['activeView', 'sidebarOpen', 'settings', 'appRailIntroStage'],
    selectSheetCoversPageHeader
  )
  const sheetTop = coversPageHeader ? 0 : WORKSPACE_TOP_CHROME_HEIGHT
  const { left: drawerLeft, leftCss: drawerLeftCss } = resolveSidebarDrawerLeftEdge({
    sidebarOpen,
    sidebarWidth,
    railWidth
  })
  const drawerBottom = `${statusBarVisible ? STATUS_BAR_RESERVE_HEIGHT : 0}px`
  const keepOpenForOutsideEvent = (event: {
    preventDefault: () => void
    detail: { originalEvent: Event }
  }): void => {
    const originalEvent = event.detail.originalEvent
    const target = originalEvent.target
    if (preserveOpenForMenu || isWorkspaceBoardKeepOpenTarget(target)) {
      event.preventDefault()
      return
    }
    const liveDrawerLeft =
      boardRef.current?.closest<HTMLElement>('[data-slot="sheet-content"]')?.getBoundingClientRect()
        .left ?? drawerLeft
    const pointerX =
      'clientX' in originalEvent && typeof originalEvent.clientX === 'number'
        ? originalEvent.clientX
        : null
    if (pointerX !== null && pointerX < liveDrawerLeft) {
      event.preventDefault()
    }
  }

  const sheetWidth = workspaceBoardSheetWidth(drawerLeftCss)
  const sheetVariables: React.CSSProperties & Record<`--${string}`, string> = {
    // How much of the window controls the header has to clear; none where the sheet starts below them or ends before them.
    '--workspace-board-controls-clearance': coversPageHeader
      ? `calc(100vw - ${drawerLeftCss} - ${sheetWidth})`
      : '100vw'
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          onOpenChange(true)
        }
      }}
      modal={false}
    >
      <SheetContent
        side="left"
        showCloseButton={false}
        ref={trackWorkspaceBoardBounds}
        surface="board"
        overlayStyle={{
          top: sheetTop,
          bottom: drawerBottom,
          left: drawerLeftCss,
          pointerEvents: 'none'
        }}
        style={{
          ...leftSidebarStyle,
          ...sheetVariables,
          left: drawerLeftCss,
          top: sheetTop,
          bottom: drawerBottom,
          height: 'auto',
          width: sheetWidth
        }}
        data-contextual-tour-target="workspace-board-surface"
        data-workspace-board-sheet=""
        data-workspace-board-drag-preview={dragPreview ? 'true' : undefined}
        onOpenAutoFocus={(event) => event.preventDefault()}
        onEscapeKeyDown={(event) => event.preventDefault()}
        onPointerDownOutside={keepOpenForOutsideEvent}
        onInteractOutside={keepOpenForOutsideEvent}
      >
        {children}
      </SheetContent>
    </Sheet>
  )
}
