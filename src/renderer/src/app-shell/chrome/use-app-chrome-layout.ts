import { useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { getExplorerTreeView } from '@/store/slices/right-sidebar/right-sidebar-route'
import { useShallow } from '@/store/shallow'
import { SYNC_FIT_PANES_EVENT } from '@/constants/terminal'
import { canShowRightSidebarForView } from '@/components/right-sidebar/visibility/right-sidebar-visibility'
import { resolveLeftSidebarStyleVariables } from '@/app-shell/appearance/left-sidebar-appearance'
import { resolveLeftTitlebarChromeLayout } from '@/app-shell/chrome/titlebar-left-chrome'
import { selectWorktreeCreationSurfaceShown } from '@/lib/workspace/creation/worktree-creation-surface'
import {
  isBotWindow,
  isSingleWorkspaceWindow
} from '@/lib/workspace/ownership/window-ownership-client'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { selectFolderWorkspaces } from '@/store/workspaces/catalog/workspace-record-fields'
import { FLOATING_TERMINAL_WORKTREE_ID } from '../../../../shared/workspace/identity/floating-workspace-id'
import { parseWorkspaceKey } from '../../../../shared/workspace/identity/workspace-scope'
import { splitWorktreeId } from '../../../../shared/worktree/id'
import { selectActiveTerminalChromeState } from './active-terminal-chrome-selector'
import {
  selectAppRailVisible,
  selectAppRailWidth,
  selectRailPageHidesWorkspaceList,
  showsWorkspaceSidebarForView
} from '../../components/app-rail/app-rail-layout'
import { useNarrowWindowRightSidebar } from './use-narrow-window-right-sidebar'
import { useFreshProfileRightSidebar } from './use-fresh-profile-right-sidebar'
import {
  hasRequestedBackgroundTerminalWorktreeMount,
  subscribeBackgroundTerminalWorktreeMountRequests
} from '../../components/terminal/workspace-mounting/background-terminal-worktree-mount'

export type AppChromeLayout = ReturnType<typeof useAppChromeLayout>

function isDanglingActiveWorkspace(state: {
  workspaceSessionReady: boolean
  activeWorktreeId: string | null
  repos: readonly { id: string }[]
  folderWorkspaces: readonly { id: string }[]
}): boolean {
  const { activeWorktreeId, workspaceSessionReady } = state
  if (!activeWorktreeId || !workspaceSessionReady) {
    return false
  }
  const folderScope = parseWorkspaceKey(activeWorktreeId)
  if (folderScope?.type === 'folder') {
    return !selectFolderWorkspaces(state).some((w) => w.id === folderScope.folderWorkspaceId)
  }
  const repoWorktree = splitWorktreeId(activeWorktreeId)
  if (repoWorktree) {
    return !state.repos.some((r) => r.id === repoWorktree.repoId)
  }
  return false
}

/** Derive titlebar, tab-strip ownership and surface mount decisions from store state. */
export function useAppChromeLayout() {
  const workspaceWindowMode = isSingleWorkspaceWindow()
  const botWindowMode = isBotWindow()
  const activeView = useAppStoreKey('activeView')
  const savedSidebarOpen = useAppStoreKey('sidebarOpen')
  const sidebarWidth = useAppStoreKey('sidebarWidth')
  // With the rail on, a rail page fills the width: the list collapses for layout only and the saved state is kept.
  const listHiddenByRailPage = useAppStoreFields(
    ['settings', 'appRailIntroStage', 'activeView'],
    selectRailPageHidesWorkspaceList
  )
  const sidebarOpen = savedSidebarOpen && !listHiddenByRailPage
  const rightSidebarOpen = useAppStoreKey('rightSidebarOpen')
  useNarrowWindowRightSidebar()
  const rightSidebarTab = useAppStoreKey('rightSidebarTab')
  const rightSidebarExplorerView = useAppStoreFields(
    ['rightSidebarExplorerView', 'activeWorktreeId', 'fileSearchStateByWorktree'],
    getExplorerTreeView
  )
  const isFullScreen = useAppStoreKey('isFullScreen')
  const statusBarVisible = useAppStoreKey('statusBarVisible')
  const {
    showTitlebarAppNameSetting,
    leftSidebarAppearanceMode,
    leftSidebarTintColor,
    leftSidebarTintOpacity
  } = useAppStoreFields(
    ['settings'],
    useShallow((s) => ({
      showTitlebarAppNameSetting: s.settings?.showTitlebarAppName,
      leftSidebarAppearanceMode: s.settings?.leftSidebarAppearanceMode,
      leftSidebarTintColor: s.settings?.leftSidebarTintColor,
      leftSidebarTintOpacity: s.settings?.leftSidebarTintOpacity
    }))
  )
  const appRailVisible =
    useAppStoreFields(['settings', 'appRailIntroStage'], selectAppRailVisible) &&
    !workspaceWindowMode
  // Zero while the rail auto-hides: it floats over the content instead of taking a column.
  const rawAppRailWidth = useAppStoreFields(
    ['settings', 'appRailPreview', 'appRailIntroStage'],
    selectAppRailWidth
  )
  const appRailWidth = workspaceWindowMode ? 0 : rawAppRailWidth
  const activePendingCreationId = useAppStoreKey('activePendingCreationId')
  // Booleans only: App owns this hook, and raw active ids would re-render the whole app on every workspace switch.
  const { hasActiveWorktree, hasTabBar, activeTabCanExpand, effectiveActiveTabExpanded } =
    useAppStoreFields(
      [
        'activeWorktreeId',
        'activeTabId',
        'tabsByWorktree',
        'canExpandPaneByTabId',
        'expandedPaneByTabId',
        'workspaceSessionReady',
        'repos',
        'folderWorkspaces'
      ],
      useShallow((s) => {
        const chrome = selectActiveTerminalChromeState(s)
        return {
          hasActiveWorktree: chrome.activeWorktreeId !== null && !isDanglingActiveWorkspace(s),
          hasTabBar: chrome.tabCount >= 2,
          activeTabCanExpand: chrome.activeTabCanExpand,
          effectiveActiveTabExpanded: chrome.effectiveActiveTabExpanded
        }
      })
    )
  useFreshProfileRightSidebar(hasActiveWorktree)
  const backgroundTerminalMountRequested = useSyncExternalStore(
    subscribeBackgroundTerminalWorktreeMountRequests,
    hasRequestedBackgroundTerminalWorktreeMount,
    hasRequestedBackgroundTerminalWorktreeMount
  )

  const leftSidebarStyle = useMemo(
    () =>
      resolveLeftSidebarStyleVariables(
        leftSidebarAppearanceMode
          ? {
              leftSidebarAppearanceMode,
              leftSidebarTintColor,
              leftSidebarTintOpacity
            }
          : null
      ),
    [leftSidebarAppearanceMode, leftSidebarTintColor, leftSidebarTintOpacity]
  )

  // Floating tabs need workbench unsaved-close/quit protection even without an active workspace.
  const floatingWorkspaceHasTabs = useAppStoreKey(
    'unifiedTabsByWorktree',
    (unifiedTabsByWorktree) =>
      (unifiedTabsByWorktree[FLOATING_TERMINAL_WORKTREE_ID]?.length ?? 0) > 0
  )
  const canMountTerminalWorkbenchNow =
    hasActiveWorktree || backgroundTerminalMountRequested || floatingWorkspaceHasTabs
  // Use state so discarded renders cannot leak the mount latch; the OR below covers this render.
  const [hasMountedTerminalWorkbench, setHasMountedTerminalWorkbench] = useState(false)
  if (canMountTerminalWorkbenchNow && !hasMountedTerminalWorkbench) {
    setHasMountedTerminalWorkbench(true)
  }
  // Lazy-mount for tabs, then retain hidden panes through temporary null selection during sleep/shutdown.
  const shouldMountTerminalWorkbench = canMountTerminalWorkbenchNow || hasMountedTerminalWorkbench
  // Creation owns faux chrome throughout; retain the previous workspace without its real chrome.
  const creationLayoutActive = useAppStoreFields(
    ['activeView', 'activePendingCreationId', 'pendingWorktreeCreations'],
    selectWorktreeCreationSurfaceShown
  )
  const workspaceChromeActive =
    activeView === 'terminal' && hasActiveWorktree && !creationLayoutActive
  // Activity/Space own full pages and hide the workspace sidebar; popped-out windows show a scoped sidebar.
  const showSidebar = showsWorkspaceSidebarForView(activeView)
  // Tasks/Landing keep sidebar-width chrome when open; creation suppresses stacked chrome.
  const stackedSidebarOpen =
    !workspaceChromeActive && !creationLayoutActive && showSidebar && sidebarOpen
  // Creation retains sidebar chrome; workspaceChromeActive gates the workspace tabs.
  const leftTitlebarChromeLayout = useMemo(
    () =>
      resolveLeftTitlebarChromeLayout({
        workspaceChromeActive,
        stackedSidebarOpen,
        creationLayoutActive,
        sidebarOpen
      }),
    [workspaceChromeActive, stackedSidebarOpen, creationLayoutActive, sidebarOpen]
  )

  // Fit terminals before paint in the width-change frame to avoid transient wrong sizes.
  useLayoutEffect(() => {
    window.dispatchEvent(new CustomEvent(SYNC_FIT_PANES_EVENT))
  }, [sidebarOpen, rightSidebarOpen, appRailWidth])

  const titlebarLeftControlsRef = useRef<HTMLDivElement | null>(null)
  const [collapsedSidebarHeaderWidth, setCollapsedSidebarHeaderWidth] = useState(0)
  useLayoutEffect(() => {
    const controls = titlebarLeftControlsRef.current
    if (!controls) {
      return
    }

    const updateWidth = (): void => {
      setCollapsedSidebarHeaderWidth(controls.getBoundingClientRect().width)
    }

    updateWidth()
    const observer = new ResizeObserver(updateWidth)
    observer.observe(controls)
    return () => observer.disconnect()
  }, [
    isFullScreen,
    showTitlebarAppNameSetting,
    showSidebar,
    leftTitlebarChromeLayout.isFloating,
    sidebarOpen,
    appRailWidth
  ])

  const workspaceSessionReady = useAppStoreKey('workspaceSessionReady')
  const showTitlebarAppName = showTitlebarAppNameSetting !== false
  const effectiveCollapsedSidebarHeaderWidth = Math.max(
    0,
    collapsedSidebarHeaderWidth - appRailWidth
  )
  const showRightSidebarControls = canShowRightSidebarForView(activeView)
  const showTitlebarExpandButton = workspaceChromeActive && !hasTabBar && effectiveActiveTabExpanded
  const statusBarShown = statusBarVisible && !workspaceWindowMode

  return useMemo(
    () => ({
      activeView,
      activePendingCreationId,
      activeTabCanExpand,
      appRailVisible,
      appRailWidth,
      botWindowMode,
      // Tab strips start right of the rail, so they only reserve the header's overhang past it.
      collapsedSidebarHeaderWidth: effectiveCollapsedSidebarHeaderWidth,
      creationLayoutActive,
      showLanding:
        workspaceSessionReady &&
        activeView === 'terminal' &&
        !hasActiveWorktree &&
        !creationLayoutActive &&
        !workspaceWindowMode &&
        !botWindowMode,
      isFullScreen,
      leftSidebarStyle,
      leftTitlebarChromeLayout,
      rightSidebarExplorerView,
      rightSidebarOpen,
      rightSidebarTab,
      shouldMountTerminalWorkbench,
      showSidebar,
      // Keep the pending composer in the same viewport as the workspace it hands off to.
      showRightSidebarControls,
      showTitlebarAppName,
      showTitlebarExpandButton,
      // Whether the list shows (the saved state, except collapsed on a rail page).
      sidebarOpen,
      // The user's saved choice and width; rail pages size the titlebar's left segment from them.
      savedSidebarOpen,
      sidebarWidth,
      listHiddenByRailPage,
      stackedSidebarOpen,
      statusBarShown,
      // Retained workbench panes need a separate visibility condition.
      terminalWorkbenchVisible: workspaceChromeActive,
      titlebarLeftControlsRef,
      workspaceChromeActive,
      workspaceWindowMode
    }),
    [
      activePendingCreationId,
      activeTabCanExpand,
      activeView,
      appRailVisible,
      appRailWidth,
      botWindowMode,
      creationLayoutActive,
      effectiveCollapsedSidebarHeaderWidth,
      hasActiveWorktree,
      isFullScreen,
      leftSidebarStyle,
      leftTitlebarChromeLayout,
      listHiddenByRailPage,
      rightSidebarExplorerView,
      rightSidebarOpen,
      rightSidebarTab,
      savedSidebarOpen,
      shouldMountTerminalWorkbench,
      showRightSidebarControls,
      showSidebar,
      showTitlebarAppName,
      showTitlebarExpandButton,
      sidebarOpen,
      sidebarWidth,
      stackedSidebarOpen,
      statusBarShown,
      workspaceChromeActive,
      workspaceSessionReady,
      workspaceWindowMode
    ]
  )
}
