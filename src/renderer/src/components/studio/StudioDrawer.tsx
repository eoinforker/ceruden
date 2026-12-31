import type React from 'react'
import type { RefObject } from 'react'
import { ScrollArea } from '@/components/ui/scroll-area'
import { useTranslate } from '@/i18n/use-translate'
import type {
  AnchorStatus,
  CommentAnchor,
  CommentThread,
  CritiqueState,
  ManualEditPatch,
  ManualEditStyles,
  SelectedElementSnapshot,
  StudioSnapshotStack,
  StudioToolMode,
  StudioViewportPreset,
  VisualVerificationState
} from '../../../../shared/studio'
import { AnchoredCommentsPanel } from './AnchoredCommentsPanel'
import type { CritiqueDispatchNotice } from './CritiqueTheaterBanners'
import { CritiqueTheaterPanel } from './CritiqueTheaterPanel'
import { ManualEditPanel } from './ManualEditPanel'
import { StudioBeforeAfterSlider } from './StudioBeforeAfterSlider'
import { StudioDesignAuditCard } from './StudioDesignAuditCard'
import { StudioDesignMemoryCard } from './StudioDesignMemoryCard'
import { StudioMotionRecorder } from './StudioMotionRecorder'
import { StudioVersionsPanel } from './versions/StudioVersionsPanel'
import { StudioViewportCheckPanel } from './StudioViewportCheckPanel'
import type { StudioSaver } from './save-to-code/SaveToCodeCard'
import type { CritiqueReplyApplyResult } from './useStudioCritiqueActions'
import type { StudioEditSubTab } from './useStudioWorkbenchState'

export type StudioDrawerProps = {
  browserPageId: string
  isWebClient: boolean
  mode: StudioToolMode
  editTab: StudioEditSubTab
  viewport: StudioViewportPreset
  pageUrl: string
  webviewRef: RefObject<Electron.WebviewTag | null>
  selected: SelectedElementSnapshot | null
  presentPatches: readonly ManualEditPatch[]
  effectiveStyles: ManualEditStyles
  effectiveText: string
  hasElementEdits: boolean
  pendingEditCount: number
  saver?: StudioSaver
  snapshotStack: StudioSnapshotStack
  verificationState: VisualVerificationState
  threads: CommentThread[]
  activeThreadId: string | null
  anchorStatuses: Record<string, AnchorStatus>
  draftAnchor: CommentAnchor | null
  canSendDirect: boolean
  critiqueState: CritiqueState
  critiqueNotice: CritiqueDispatchNotice | null
  isStartingCritique: boolean
  onEditTabChange: (tab: StudioEditSubTab) => void
  onSelectViewport: (preset: StudioViewportPreset) => void
  onVerificationChange: (next: VisualVerificationState) => void
  onCaptureSnapshot: (label: string) => void
  onUndoSnapshot: () => void
  onRedoSnapshot: () => void
  onSendCustomPrompt: (prompt: string) => Promise<boolean>
  onRequestNewPin: () => void
  onCancelDraft: () => void
  onCreateThread: (anchor: CommentAnchor, body: string, author: string) => void
  onSelectThread: (threadId: string) => void
  onAddReply: (threadId: string, body: string, author: string) => void
  onToggleResolved: (threadId: string) => void
  onDeleteThread: (threadId: string) => void
  onCopyOpenNotes: () => Promise<boolean> | boolean
  onInterruptCritique: () => void
  onStartCritique: () => void
  onApplyCritiqueReply: (rawText: string) => CritiqueReplyApplyResult
  onResetCritique: () => void
  onCopyCritiqueBrief: () => void
  onChangeStyles: (styles: Partial<ManualEditStyles>) => void
  onChangeText: (value: string) => void
  onResetElement: () => void
  onResetAll: () => void
  onCopyCss: () => Promise<boolean> | boolean
  onCopyForAgent: () => Promise<boolean> | boolean
}

export function StudioDrawer(props: StudioDrawerProps): React.JSX.Element {
  const t = useTranslate()
  const defaultAuthor = t('perient.studio.comments.defaultAuthor', 'You')
  const editTabs: { id: StudioEditSubTab; label: string }[] = [
    { id: 'inspect', label: t('ceruden.studio.subtab.inspect', 'Inspect') },
    { id: 'versions', label: t('ceruden.studio.subtab.versions', 'Versions') },
    { id: 'diff', label: t('ceruden.studio.subtab.diff', 'Diff') },
    { id: 'verify', label: t('ceruden.studio.subtab.verify', 'Check') },
    { id: 'motion', label: t('ceruden.studio.subtab.motion', 'Motion') }
  ]

  return (
    <aside
      className="studio-drawer"
      data-ceruden-studio-page={props.browserPageId}
      data-page-url={props.pageUrl || undefined}
      aria-label={t('ceruden.studio.drawerAria', 'Ceruden Studio inspector')}
    >
      {props.isWebClient ? (
        <div className="p-3">
          <div className="studio-banner flex flex-col gap-1" data-phase="pending">
            <span className="font-semibold text-foreground">
              {t('perient.studio.webUnavailableTitle', 'Desktop app required')}
            </span>
            <p className="text-muted-foreground">
              {t(
                'ceruden.studio.webUnavailableBody',
                'Ceruden Studio inspects an embedded desktop browser view and is unavailable on paired web.'
              )}
            </p>
          </div>
        </div>
      ) : (
        <>
          {props.mode === 'comment' ? (
            <AnchoredCommentsPanel
              threads={props.threads}
              activeThreadId={props.activeThreadId}
              anchorStatuses={props.anchorStatuses}
              draftAnchor={props.draftAnchor}
              onRequestNewPin={props.onRequestNewPin}
              onCancelDraft={props.onCancelDraft}
              onCreateThread={(anchor, body) => props.onCreateThread(anchor, body, defaultAuthor)}
              onSelectThread={props.onSelectThread}
              onAddReply={(threadId, body) => props.onAddReply(threadId, body, defaultAuthor)}
              onToggleResolved={props.onToggleResolved}
              onDeleteThread={props.onDeleteThread}
              onCopyOpenNotes={props.onCopyOpenNotes}
            />
          ) : props.mode === 'critique' ? (
            <CritiqueTheaterPanel
              state={props.critiqueState}
              hasActiveAgent={props.canSendDirect}
              isStarting={props.isStartingCritique}
              dispatchNotice={props.critiqueNotice}
              onInterrupt={props.onInterruptCritique}
              onStartCritique={props.onStartCritique}
              onApplyCritiqueReply={props.onApplyCritiqueReply}
              onResetCritique={props.onResetCritique}
              onCopyCritiqueBrief={props.onCopyCritiqueBrief}
            />
          ) : (
            <div className="flex min-h-0 flex-1 flex-col">
              <div className="border-b border-border px-2.5 py-1.5">
                <div
                  className="studio-segment flex w-full"
                  role="tablist"
                  aria-label={t('ceruden.studio.subtab.aria', 'Edit tools')}
                >
                  {editTabs.map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={props.editTab === tab.id}
                      aria-pressed={props.editTab === tab.id}
                      className="studio-seg-btn flex-1 justify-center"
                      onClick={() => props.onEditTabChange(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {props.editTab === 'inspect' ? (
                <ManualEditPanel
                  selected={props.selected}
                  effectiveStyles={props.effectiveStyles}
                  effectiveText={props.effectiveText}
                  hasElementEdits={props.hasElementEdits}
                  pendingEditCount={props.pendingEditCount}
                  saver={props.saver}
                  onChangeStyles={props.onChangeStyles}
                  onChangeText={props.onChangeText}
                  onResetElement={props.onResetElement}
                  onResetAll={props.onResetAll}
                  onCopyCss={props.onCopyCss}
                  onCopyForAgent={props.onCopyForAgent}
                />
              ) : (
                <ScrollArea className="min-h-0 flex-1">
                  {props.editTab === 'versions' ? (
                    <StudioVersionsPanel
                      pageUrl={props.pageUrl}
                      selected={props.selected}
                      onSend={props.onSendCustomPrompt}
                    />
                  ) : props.editTab === 'diff' ? (
                    <StudioBeforeAfterSlider
                      browserPageId={props.browserPageId}
                      pageUrl={props.pageUrl}
                      patches={props.presentPatches}
                      snapshotStack={props.snapshotStack}
                      onCaptureSnapshot={props.onCaptureSnapshot}
                      onUndoSnapshot={props.onUndoSnapshot}
                      onRedoSnapshot={props.onRedoSnapshot}
                      onSendToAgent={props.onSendCustomPrompt}
                    />
                  ) : props.editTab === 'verify' ? (
                    <StudioViewportCheckPanel
                      pageUrl={props.pageUrl}
                      currentViewport={props.viewport}
                      webviewRef={props.webviewRef}
                      verificationState={props.verificationState}
                      onVerificationChange={props.onVerificationChange}
                      onSelectViewport={props.onSelectViewport}
                      onSendReportToAgent={props.onSendCustomPrompt}
                    />
                  ) : (
                    <StudioMotionRecorder
                      pageUrl={props.pageUrl}
                      selected={props.selected}
                      onSendMotionBrief={props.onSendCustomPrompt}
                    />
                  )}
                </ScrollArea>
              )}
            </div>
          )}
          <StudioDesignMemoryCard
            patches={props.presentPatches}
            critiqueState={props.critiqueState}
            threads={props.threads}
          />
          <StudioDesignAuditCard pageUrl={props.pageUrl} />
        </>
      )}
    </aside>
  )
}
