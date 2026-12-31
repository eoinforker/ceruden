import type React from 'react'
import {
  useCallback,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type RefObject
} from 'react'
import { createPortal } from 'react-dom'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import type { BrowserViewportPresetId } from '../../../../shared/browser/workspaces/browser-workspace-types'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import type {
  AnchorStatus,
  CommentAnchor,
  SelectedElementSnapshot,
  StudioToolMode
} from '../../../../shared/studio'
import { useStudioComments } from './comments-store'
import { StudioSurface } from './StudioSurface'
import type { StudioAnnotationSender } from './studio-agent-delivery'
import { StudioToolbar } from './StudioToolbar'
import { useSaveToCode } from './save-to-code/useSaveToCode'
import { useStudioAgentTarget } from './useStudioAgentTarget'
import { useStudioCloseGuard } from './useStudioCloseGuard'
import { useStudioDispatchActions } from './useStudioDispatchActions'
import { useStudioEditHistory } from './useStudioEditHistory'
import { useStudioKeyboardShortcuts } from './useStudioKeyboardShortcuts'
import { useStudioSettlingEdits } from './useStudioSettlingEdits'
import {
  createDraftAnchorFromSelection,
  useStudioViewportController
} from './useStudioViewportController'
import { useStudioWebviewBridge } from './useStudioWebviewBridge'
import { useStudioWorkbenchState } from './useStudioWorkbenchState'
import './studio.css'

export { StudioToggleButton, type StudioToggleButtonProps } from './StudioToggleButton'

export type StudioHostProps = {
  browserPageId: string
  workspaceId: string
  worktreeId?: string
  isActive?: boolean
  pageUrl: string
  documentGeneration: number
  viewportPresetId: BrowserViewportPresetId | null
  webviewRef: RefObject<Electron.WebviewTag | null>
  chromeHeaderRef: RefObject<HTMLDivElement | null>
  drawerContainer: HTMLDivElement | null
  annotationSend?: StudioAnnotationSender | null
  requestCloseRef?: MutableRefObject<(() => void) | null>
  onClose: () => void
}

export function StudioHost({
  browserPageId,
  workspaceId,
  worktreeId,
  isActive = true,
  pageUrl,
  documentGeneration,
  viewportPresetId,
  webviewRef,
  chromeHeaderRef,
  drawerContainer,
  annotationSend = null,
  requestCloseRef,
  onClose
}: StudioHostProps): React.JSX.Element {
  const isWebClient = isWebClientLocation()
  const [nonce] = useState(createNonSecureContextUuid)
  const [toolbarContainer, setToolbarContainer] = useState<HTMLDivElement | null>(null)
  const [mode, setMode] = useState<StudioToolMode>('edit')
  const [selected, setSelected] = useState<SelectedElementSnapshot | null>(null)
  const [draftAnchor, setDraftAnchor] = useState<CommentAnchor | null>(null)
  const [anchorStatuses, setAnchorStatuses] = useState<Record<string, AnchorStatus>>({})
  const comments = useStudioComments(workspaceId)
  const { threads } = comments

  const hasSender = Boolean(annotationSend && worktreeId)
  const activeTargetLabel = useStudioAgentTarget({
    enabled: hasSender,
    worktreeId,
    activeGroupId: annotationSend?.activeGroupId
  })
  const canSendDirect = hasSender && activeTargetLabel !== null
  const abortConfirmRef = useRef<() => void>(() => {})

  useLayoutEffect(() => {
    setToolbarContainer(chromeHeaderRef.current)
  }, [chromeHeaderRef])

  const { viewport, handleViewportChange } = useStudioViewportController(
    browserPageId,
    viewportPresetId
  )
  const edits = useStudioEditHistory(selected)
  const workbench = useStudioWorkbenchState({
    presentPatches: edits.history.present,
    onRestorePatches: edits.handleRestorePatches
  })
  const openCommentCount = useMemo(() => threads.filter((item) => !item.resolved).length, [threads])
  const settling = useStudioSettlingEdits(edits.handleSettlePatches)
  const dispatch = useStudioDispatchActions({
    worktreeId,
    annotationSend,
    browserPageId,
    webviewRef,
    pageUrl,
    viewport,
    presentPatches: edits.history.present,
    guides: workbench.guides,
    threads,
    anchorStatuses,
    onEditsSent: settling.begin
  })
  const saver = useSaveToCode({
    browserPageId,
    worktreeId,
    webviewRef,
    patches: edits.history.present,
    settling
  })
  const closeGuard = useStudioCloseGuard({
    hasUnsentEdits:
      edits.pendingEditCount > 0 && edits.history.present !== dispatch.lastSentPresent,
    hasDraftComment: draftAnchor !== null,
    pendingEditCount: edits.pendingEditCount,
    requestCloseRef,
    onClose
  })
  useLayoutEffect(() => {
    abortConfirmRef.current = closeGuard.abortConfirm
  }, [closeGuard.abortConfirm])

  const handleBridgeCommentPin = useCallback((anchor: CommentAnchor) => {
    setMode('comment')
    setDraftAnchor(anchor)
  }, [])
  const handleClearSelectionState = useCallback(() => setSelected(null), [])
  const { resetOnNavigate } = dispatch
  const { handleResetHistory } = edits
  const { resetWorkbenchOnNavigate, closeCanvas } = workbench
  const { pageReloaded } = saver

  const handleDocumentNavigate = useCallback(() => {
    abortConfirmRef.current()
    setSelected(null)
    setDraftAnchor(null)
    setAnchorStatuses({})
    resetOnNavigate()
    handleResetHistory()
    resetWorkbenchOnNavigate()
    pageReloaded()
  }, [handleResetHistory, pageReloaded, resetOnNavigate, resetWorkbenchOnNavigate])

  const { resetSelection, watchPage, stopWatchingPage } = useStudioWebviewBridge({
    nonce,
    webviewRef,
    pageUrl,
    documentGeneration,
    mode,
    overridesCss: edits.overridesCss,
    collapsed: edits.collapsed,
    threads,
    onSelect: setSelected,
    onClear: handleClearSelectionState,
    onTextCommit: edits.handleBridgeTextCommit,
    onCommentPin: handleBridgeCommentPin,
    onAnchorStatuses: setAnchorStatuses,
    onPageUpdated: settling.finish,
    onNavigate: handleDocumentNavigate
  })

  const { connect } = settling
  useLayoutEffect(
    () => connect({ watchPage, stopWatchingPage }),
    [connect, stopWatchingPage, watchPage]
  )

  const handleCancelDraft = useCallback(() => setDraftAnchor(null), [])
  const handleExitComment = useCallback(() => setMode('edit'), [])
  const handleClearSelection = useCallback(() => {
    setSelected(null)
    resetSelection()
  }, [resetSelection])
  const handleModeChange = useCallback(
    (nextMode: StudioToolMode) => {
      closeCanvas()
      setMode(nextMode)
    },
    [closeCanvas]
  )

  useStudioKeyboardShortcuts({
    enabled: isActive && !isWebClient,
    browserPageId,
    confirmOpen: closeGuard.confirmOpen,
    mode,
    canUndo: edits.history.past.length > 0,
    canRedo: edits.history.future.length > 0,
    hasDraftAnchor: draftAnchor !== null,
    hasSelection: selected !== null,
    onUndo: edits.handleUndo,
    onRedo: edits.handleRedo,
    onCancelDraft: handleCancelDraft,
    onClearSelection: handleClearSelection,
    onExitComment: handleExitComment,
    onRequestClose: closeGuard.requestClose
  })

  const toolbar = (
    <StudioToolbar
      pageId={browserPageId}
      mode={mode}
      viewport={viewport}
      canUndo={edits.history.past.length > 0}
      canRedo={edits.history.future.length > 0}
      pendingEditCount={edits.pendingEditCount}
      openCommentCount={openCommentCount}
      canCopyForAgent={
        edits.pendingEditCount > 0 || openCommentCount > 0 || workbench.guides.length > 0
      }
      canSendDirect={canSendDirect}
      targetLabel={activeTargetLabel}
      deliveryStatus={dispatch.deliveryStatus}
      rulersVisible={workbench.rulersVisible}
      canvasOpen={workbench.canvasOpen}
      onToggleRulers={workbench.toggleRulers}
      onToggleCanvas={workbench.toggleCanvas}
      onModeChange={handleModeChange}
      onViewportChange={handleViewportChange}
      onUndo={edits.handleUndo}
      onRedo={edits.handleRedo}
      onCopyForAgent={dispatch.sendOrCopyForAgent}
      onClose={closeGuard.requestClose}
    />
  )

  const studioSurface = (
    <StudioSurface
      browserPageId={browserPageId}
      isWebClient={isWebClient}
      mode={mode}
      viewport={viewport}
      pageUrl={pageUrl}
      webviewRef={webviewRef}
      selected={selected}
      anchorStatuses={anchorStatuses}
      draftAnchor={draftAnchor}
      canSendDirect={canSendDirect}
      edits={edits}
      workbench={workbench}
      dispatch={dispatch}
      comments={comments}
      saver={saver}
      onSelectViewport={handleViewportChange}
      onRequestNewPin={() => {
        setMode('comment')
        setDraftAnchor(createDraftAnchorFromSelection(selected))
      }}
      onCancelDraft={handleCancelDraft}
      onCreateThread={(anchor, body, author) => {
        comments.addThread({ pageUrl, anchor, body, author })
        setDraftAnchor(null)
      }}
    />
  )

  return (
    <>
      {toolbarContainer ? (
        createPortal(toolbar, toolbarContainer)
      ) : (
        <div className="pointer-events-auto">{toolbar}</div>
      )}
      {drawerContainer ? (
        createPortal(studioSurface, drawerContainer)
      ) : (
        <div className="pointer-events-auto ml-auto flex min-h-0 flex-1">{studioSurface}</div>
      )}
    </>
  )
}

export default StudioHost
