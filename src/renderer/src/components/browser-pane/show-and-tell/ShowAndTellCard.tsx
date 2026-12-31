import { lazy, Suspense, useMemo } from 'react'
import { ShowAndTellCardView } from './ShowAndTellCardView'
import { formatAgentTypeLabel } from '../../../../../shared/agent-status/presentation/agent-type-label'
import { LiveSendMenu } from './LiveSendMenu'
import { useLivePageSend } from './use-live-page-send'
import { usePageRecording } from './use-page-recording'
import { usePageRecordingSend } from './use-page-recording-send'

const ReviewNotesSendMenuContent = lazy(async () => {
  const module = await import('@/components/editor/review-note-delivery/ReviewNotesSendMenuContent')
  return { default: module.ReviewNotesSendMenuContent }
})

/** Mounting starts recording the page; closing drops what wasn't sent. */
export default function ShowAndTellCard({
  browserPageId,
  worktreeId,
  isActive,
  onClose
}: {
  browserPageId: string
  worktreeId: string
  isActive: boolean
  onClose: () => void
}): React.JSX.Element {
  const recording = usePageRecording(browserPageId, isActive)
  const live = useLivePageSend(worktreeId, recording)
  const unsent = useMemo(
    () => recording.entries.filter((entry) => !live.sentIds.has(entry.id)),
    [live.sentIds, recording.entries]
  )
  const send = usePageRecordingSend({
    worktreeId,
    entries: unsent,
    note: recording.note,
    endFrame: recording.endFrame,
    onSent: onClose
  })
  return (
    <ShowAndTellCardView
      recording={recording}
      onClose={onClose}
      live={{
        agent: live.target ? formatAgentTypeLabel(live.target.agentType) : null,
        state: live.state,
        sentIds: live.sentIds,
        unconfirmed: live.unconfirmed,
        onStop: live.stop,
        menu: <LiveSendMenu worktreeId={worktreeId} onPick={live.start} />
      }}
      send={{
        ...send,
        menu: (
          <Suspense fallback={null}>
            <ReviewNotesSendMenuContent
              worktreeId={worktreeId}
              groupId={send.groupId}
              prompt={send.prompt}
              promptDelivery="submit-after-ready"
              launchSource="notes_send"
              onPromptDelivered={onClose}
            />
          </Suspense>
        )
      }}
    />
  )
}
