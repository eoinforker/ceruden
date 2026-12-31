import type React from 'react'
import type { RefObject } from 'react'
import {
  buildStudioStylesheet,
  formatKeepVersionBrief,
  type AnchorStatus,
  type CommentAnchor,
  type SelectedElementSnapshot,
  type StudioToolMode,
  type StudioViewportPreset
} from '../../../../shared/studio'
import type { useStudioComments } from './comments-store'
import { DesignBoard } from './design/DesignBoard'
import { readPagePalette } from './design/design-page-palette'
import { useDesignBrief } from './design/use-design-brief'
import { PageVersionsBar } from './versions/PageVersionsBar'
import { usePageVersions } from './versions/use-page-versions'
import { useDesignProject } from './design/use-design-project'
import { StudioDrawer } from './StudioDrawer'
import { copyStudioText } from './studio-screenshot'
import { StudioRulersOverlay } from './StudioRulersOverlay'
import type { StudioSaver } from './save-to-code/SaveToCodeCard'
import type { useStudioDispatchActions } from './useStudioDispatchActions'
import type { useStudioEditHistory } from './useStudioEditHistory'
import type { useStudioWorkbenchState } from './useStudioWorkbenchState'

export type StudioSurfaceProps = {
  browserPageId: string
  isWebClient: boolean
  mode: StudioToolMode
  viewport: StudioViewportPreset
  pageUrl: string
  webviewRef: RefObject<Electron.WebviewTag | null>
  selected: SelectedElementSnapshot | null
  anchorStatuses: Record<string, AnchorStatus>
  draftAnchor: CommentAnchor | null
  canSendDirect: boolean
  edits: ReturnType<typeof useStudioEditHistory>
  workbench: ReturnType<typeof useStudioWorkbenchState>
  dispatch: ReturnType<typeof useStudioDispatchActions>
  comments: ReturnType<typeof useStudioComments>
  saver: StudioSaver
  onSelectViewport: (preset: StudioViewportPreset) => void
  onRequestNewPin: () => void
  onCancelDraft: () => void
  onCreateThread: (anchor: CommentAnchor, body: string, author: string) => void
}

/** Renders Ceruden Studio rulers overlay, Blank Canvas board, and inspector drawer inside the viewport container. */
export function StudioSurface({
  browserPageId,
  isWebClient,
  mode,
  viewport,
  pageUrl,
  webviewRef,
  selected,
  anchorStatuses,
  draftAnchor,
  canSendDirect,
  edits,
  workbench,
  dispatch,
  comments,
  saver,
  onSelectViewport,
  onRequestNewPin,
  onCancelDraft,
  onCreateThread
}: StudioSurfaceProps): React.JSX.Element {
  const buildProject = useDesignProject()
  const sendDesign = useDesignBrief(dispatch.sendCustomPrompt)
  const { versions, show } = usePageVersions(webviewRef, !isWebClient)
  return (
    <>
      {!isWebClient && !workbench.canvasOpen ? (
        <PageVersionsBar
          versions={versions}
          onShow={show}
          onKeep={(entry) => dispatch.sendCustomPrompt(formatKeepVersionBrief(entry, pageUrl))}
        />
      ) : null}
      {!isWebClient ? (
        <StudioRulersOverlay
          visible={workbench.rulersVisible && !workbench.canvasOpen}
          guides={workbench.guides}
          onGuidesChange={workbench.setGuides}
        />
      ) : null}
      {!isWebClient && workbench.canvasOpen ? (
        <DesignBoard
          readPageColors={() => {
            const webview = webviewRef.current
            return webview ? readPagePalette(webview) : Promise.reject(new Error('No page'))
          }}
          onSendToAgent={sendDesign}
          onBuildProject={buildProject}
          onClose={workbench.closeCanvas}
        />
      ) : null}
      <StudioDrawer
        browserPageId={browserPageId}
        isWebClient={isWebClient}
        mode={mode}
        editTab={workbench.editTab}
        viewport={viewport}
        pageUrl={pageUrl}
        webviewRef={webviewRef}
        selected={selected}
        presentPatches={edits.history.present}
        effectiveStyles={edits.effectiveStyles}
        effectiveText={edits.effectiveText}
        hasElementEdits={Boolean(edits.selectedCollapsed)}
        pendingEditCount={edits.pendingEditCount}
        saver={saver}
        snapshotStack={workbench.snapshotStack}
        verificationState={workbench.verificationState}
        threads={comments.threads}
        activeThreadId={comments.activeThreadId}
        anchorStatuses={anchorStatuses}
        draftAnchor={draftAnchor}
        canSendDirect={canSendDirect}
        critiqueState={dispatch.critiqueState}
        critiqueNotice={dispatch.critiqueNotice}
        isStartingCritique={dispatch.isStartingCritique}
        onEditTabChange={workbench.setEditTab}
        onSelectViewport={onSelectViewport}
        onVerificationChange={workbench.setVerificationState}
        onCaptureSnapshot={workbench.captureSnapshot}
        onUndoSnapshot={workbench.undoVisualSnapshot}
        onRedoSnapshot={workbench.redoVisualSnapshot}
        onSendCustomPrompt={(prompt) => dispatch.sendCustomPrompt(prompt)}
        onRequestNewPin={onRequestNewPin}
        onCancelDraft={onCancelDraft}
        onCreateThread={onCreateThread}
        onSelectThread={comments.selectThread}
        onAddReply={comments.addReply}
        onToggleResolved={comments.toggleResolved}
        onDeleteThread={comments.deleteThread}
        onCopyOpenNotes={dispatch.copyOpenNotes}
        onInterruptCritique={dispatch.interruptCritique}
        onStartCritique={() => void dispatch.startCritique()}
        onApplyCritiqueReply={dispatch.applyCritiqueReply}
        onResetCritique={dispatch.resetCritique}
        onCopyCritiqueBrief={dispatch.copyCritiqueBrief}
        onChangeStyles={edits.handleChangeStyles}
        onChangeText={edits.handleChangeText}
        onResetElement={edits.handleResetElement}
        onResetAll={edits.handleResetAll}
        onCopyCss={() => copyStudioText(buildStudioStylesheet(edits.history.present))}
        onCopyForAgent={dispatch.sendOrCopyForAgent}
      />
    </>
  )
}
