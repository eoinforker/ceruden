import { useCallback, useEffect, useRef, useState, type RefObject } from 'react'
import { toast } from 'sonner'
import {
  formatCommentThreadsForAgent,
  formatEditPatchesForAgent,
  formatGuidesForAgent,
  type AlignmentGuide,
  type AnchorStatus,
  type CommentThread,
  type CritiqueState,
  type ManualEditPatch,
  type StudioViewportPreset
} from '../../../../shared/studio'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useTranslate } from '@/i18n/use-translate'
import { runWithCleanup } from '@/lib/run-with-cleanup'
import type { CritiqueDispatchNotice } from './CritiqueTheaterBanners'
import { deliverStudioPrompt, type StudioAnnotationSender } from './studio-agent-delivery'
import { describeStudioElementSources } from './studio-element-sources'
import { copyStudioText } from './studio-screenshot'
import type { StudioDeliveryStatus } from './StudioToolbar'
import { useStudioCritiqueActions, type CritiqueReplyApplyResult } from './useStudioCritiqueActions'

/** Coordinates sending/copying Ceruden Studio edits, guides, notes, briefs, and 5-lane critiques. */
export function useStudioDispatchActions({
  worktreeId,
  annotationSend,
  browserPageId,
  webviewRef,
  pageUrl,
  viewport,
  presentPatches,
  guides = [],
  threads,
  anchorStatuses,
  onEditsSent
}: {
  worktreeId?: string
  annotationSend: StudioAnnotationSender | null
  browserPageId: string
  webviewRef: RefObject<Electron.WebviewTag | null>
  pageUrl: string
  viewport: StudioViewportPreset
  presentPatches: readonly ManualEditPatch[]
  guides?: readonly AlignmentGuide[]
  threads: readonly CommentThread[]
  anchorStatuses: Readonly<Record<string, AnchorStatus>>
  onEditsSent: (patches: readonly ManualEditPatch[]) => void
}): {
  deliveryStatus: StudioDeliveryStatus
  lastSentPresent: readonly ManualEditPatch[] | null
  critiqueState: CritiqueState
  critiqueNotice: CritiqueDispatchNotice | null
  isStartingCritique: boolean
  sendOrCopyForAgent: () => Promise<boolean>
  sendCustomPrompt: (prompt: string, screenshotPath?: string | null) => Promise<boolean>
  copyOpenNotes: () => Promise<boolean>
  startCritique: () => Promise<void>
  applyCritiqueReply: (rawText: string) => CritiqueReplyApplyResult
  interruptCritique: () => void
  resetCritique: () => void
  copyCritiqueBrief: () => void
  resetOnNavigate: () => void
} {
  const t = useTranslate()
  const mountedRef = useMountedRef()
  const [deliveryStatus, setDeliveryStatus] = useState<StudioDeliveryStatus>('idle')
  const [lastSentPresent, setLastSentPresent] = useState<readonly ManualEditPatch[] | null>(null)
  const sendingRef = useRef(false)
  const statusTimerRef = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(statusTimerRef.current), [])

  const flashDeliveryStatus = useCallback(
    (status: 'sent' | 'copied') => {
      window.clearTimeout(statusTimerRef.current)
      setDeliveryStatus(status)
      statusTimerRef.current = window.setTimeout(() => {
        if (mountedRef.current) {
          setDeliveryStatus('idle')
        }
      }, 2200)
    },
    [mountedRef]
  )

  const deliverPromptText = useCallback(
    async (
      prompt: string,
      markSentPatches?: readonly ManualEditPatch[],
      screenshotPath?: string | null
    ): Promise<boolean> => {
      if (sendingRef.current || !prompt.trim()) {
        return false
      }
      sendingRef.current = true
      window.clearTimeout(statusTimerRef.current)
      setDeliveryStatus('sending')
      return runWithCleanup(
        async () => {
          const outcome = await deliverStudioPrompt({
            worktreeId,
            annotationSend,
            webview: webviewRef.current,
            prompt,
            screenshotPath
          })
          if (!mountedRef.current) {
            return outcome.kind === 'sent' || outcome.kind === 'copied'
          }
          if (outcome.kind === 'sent') {
            if (markSentPatches) {
              setLastSentPresent(markSentPatches)
              onEditsSent(markSentPatches)
            }
            flashDeliveryStatus('sent')
            toast.success(t('perient.studio.action.sentToAgent', 'Sent to agent'), {
              description: outcome.withScreenshot
                ? t(
                    'perient.studio.action.sentWithScreenshot',
                    'Sent to {{target}} with screenshot.',
                    {
                      target: outcome.targetLabel
                    }
                  )
                : outcome.targetLabel
            })
            return true
          }
          if (outcome.kind === 'copied') {
            flashDeliveryStatus('copied')
            toast.success(t('perient.studio.action.copiedToClipboard', 'Copied to clipboard'), {
              description:
                outcome.reason === 'no-target'
                  ? t(
                      'perient.studio.action.copiedNoAgent',
                      'No active agent session in this workspace.'
                    )
                  : undefined
            })
            return true
          }
          setDeliveryStatus('idle')
          if (outcome.kind === 'unconfirmed' || outcome.kind === 'failed') {
            toast.info(outcome.message)
          }
          return false
        },
        () => {
          sendingRef.current = false
        }
      )
    },
    [annotationSend, flashDeliveryStatus, mountedRef, onEditsSent, t, webviewRef, worktreeId]
  )

  const sendOrCopyForAgent = useCallback(async (): Promise<boolean> => {
    const prompt = [
      formatEditPatchesForAgent(presentPatches, pageUrl),
      formatGuidesForAgent(guides, { pageUrl }),
      formatCommentThreadsForAgent(threads, pageUrl, { statuses: anchorStatuses }),
      await describeStudioElementSources(browserPageId, presentPatches, threads)
    ]
      .filter(Boolean)
      .join('\n\n')
    return deliverPromptText(prompt, presentPatches)
  }, [anchorStatuses, browserPageId, deliverPromptText, guides, pageUrl, presentPatches, threads])

  const sendCustomPrompt = useCallback(
    (prompt: string, screenshotPath?: string | null) =>
      deliverPromptText(prompt, undefined, screenshotPath),
    [deliverPromptText]
  )

  const copyOpenNotes = useCallback(async () => {
    const ok = await copyStudioText(
      formatCommentThreadsForAgent(threads, pageUrl, { statuses: anchorStatuses })
    )
    if (ok) {
      toast.success(t('perient.studio.action.copiedToClipboard', 'Copied to clipboard'))
    }
    return ok
  }, [anchorStatuses, pageUrl, t, threads])

  const critique = useStudioCritiqueActions({
    worktreeId,
    annotationSend,
    webviewRef,
    pageUrl,
    viewport,
    presentPatches,
    threads,
    anchorStatuses,
    sendingRef
  })

  const { clearCritiqueNotice } = critique
  const resetOnNavigate = useCallback(() => {
    setLastSentPresent(null)
    clearCritiqueNotice()
  }, [clearCritiqueNotice])

  return {
    deliveryStatus,
    lastSentPresent,
    critiqueState: critique.critiqueState,
    critiqueNotice: critique.critiqueNotice,
    isStartingCritique: critique.isStartingCritique,
    sendOrCopyForAgent,
    sendCustomPrompt,
    copyOpenNotes,
    startCritique: critique.startCritique,
    applyCritiqueReply: critique.applyCritiqueReply,
    interruptCritique: critique.interruptCritique,
    resetCritique: critique.resetCritique,
    copyCritiqueBrief: critique.copyCritiqueBrief,
    resetOnNavigate
  }
}
