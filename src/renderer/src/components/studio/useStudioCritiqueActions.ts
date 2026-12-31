import { useCallback, useReducer, useState, type RefObject } from 'react'
import { toast } from 'sonner'
import { createNonSecureContextUuid } from '../../../../shared/identifiers/non-secure-context-uuid'
import {
  createInitialCritiqueState,
  CRITIQUE_PANELIST_ROLES,
  critiqueReducer,
  formatCommentThreadsForAgent,
  formatEditPatchesForAgent,
  parseCritiqueStreamBlock,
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
import {
  buildStudioCritiquePrompt,
  STUDIO_CRITIQUE_MAX_ROUNDS,
  STUDIO_CRITIQUE_SCALE,
  STUDIO_CRITIQUE_THRESHOLD
} from './studio-critique-prompt'
import { isShowingPageError } from '../browser-pane/page-error/use-page-error'
import { copyStudioText } from './studio-screenshot'

export type CritiqueReplyApplyResult = {
  applied: boolean
  roundsParsed: number
  composite: number | null
}

/** Manages Critique Theater lifecycle, agent dispatch, and live reply parsing into scores. */
export function useStudioCritiqueActions({
  worktreeId,
  annotationSend,
  webviewRef,
  pageUrl,
  viewport,
  presentPatches,
  threads,
  anchorStatuses,
  sendingRef
}: {
  worktreeId?: string
  annotationSend: StudioAnnotationSender | null
  webviewRef: RefObject<Electron.WebviewTag | null>
  pageUrl: string
  viewport: StudioViewportPreset
  presentPatches: readonly ManualEditPatch[]
  threads: readonly CommentThread[]
  anchorStatuses: Readonly<Record<string, AnchorStatus>>
  sendingRef: RefObject<boolean>
}): {
  critiqueState: CritiqueState
  critiqueNotice: CritiqueDispatchNotice | null
  isStartingCritique: boolean
  startCritique: () => Promise<void>
  applyCritiqueReply: (rawText: string) => CritiqueReplyApplyResult
  interruptCritique: () => void
  resetCritique: () => void
  copyCritiqueBrief: () => void
  clearCritiqueNotice: () => void
} {
  const t = useTranslate()
  const mountedRef = useMountedRef()
  const [isStartingCritique, setIsStartingCritique] = useState(false)
  const [critiqueNotice, setCritiqueNotice] = useState<CritiqueDispatchNotice | null>(null)
  const [critiqueState, dispatchCritique] = useReducer(
    critiqueReducer,
    undefined,
    createInitialCritiqueState
  )

  const buildCritiqueBrief = useCallback(
    () =>
      buildStudioCritiquePrompt({
        pageUrl,
        viewport,
        pendingEditsMarkdown: formatEditPatchesForAgent(presentPatches, pageUrl),
        openCommentsMarkdown: formatCommentThreadsForAgent(threads, pageUrl, {
          statuses: anchorStatuses
        }),
        t
      }),
    [anchorStatuses, pageUrl, presentPatches, t, threads, viewport]
  )

  const startCritique = useCallback(async () => {
    if (isStartingCritique || sendingRef.current) {
      return
    }
    sendingRef.current = true
    setIsStartingCritique(true)
    setCritiqueNotice(null)
    await runWithCleanup(
      async () => {
        if (await isShowingPageError(webviewRef.current)) {
          setCritiqueNotice({
            status: 'failed',
            message: t(
              'ceruden.studio.critique.pageBroken',
              'This page is showing an error. Fix it first, then ask for a critique.'
            )
          })
          return
        }
        const outcome = await deliverStudioPrompt({
          worktreeId,
          annotationSend,
          webview: webviewRef.current,
          prompt: buildCritiqueBrief(),
          screenshotFileName: 'ceruden-studio-critique.png'
        })
        if (!mountedRef.current) {
          return
        }
        if (outcome.kind === 'sent') {
          dispatchCritique({
            type: 'run_started',
            runId: createNonSecureContextUuid(),
            cast: [...CRITIQUE_PANELIST_ROLES],
            maxRounds: STUDIO_CRITIQUE_MAX_ROUNDS,
            threshold: STUDIO_CRITIQUE_THRESHOLD,
            scale: STUDIO_CRITIQUE_SCALE
          })
          setCritiqueNotice({
            status: 'sent',
            targetLabel: outcome.targetLabel,
            withScreenshot: outcome.withScreenshot
          })
          toast.success(t('perient.studio.action.sentToAgent', 'Sent to agent'), {
            description: outcome.targetLabel
          })
          return
        }
        if (outcome.kind === 'copied') {
          setCritiqueNotice({ status: 'copied' })
          toast.success(t('perient.studio.action.copiedToClipboard', 'Copied to clipboard'))
          return
        }
        if (outcome.kind === 'unconfirmed' || outcome.kind === 'failed') {
          setCritiqueNotice({ status: 'failed', message: outcome.message })
          toast.info(outcome.message)
        }
      },
      () => {
        sendingRef.current = false
        if (mountedRef.current) {
          setIsStartingCritique(false)
        }
      }
    )
  }, [
    annotationSend,
    buildCritiqueBrief,
    isStartingCritique,
    mountedRef,
    sendingRef,
    t,
    webviewRef,
    worktreeId
  ])

  const applyCritiqueReply = useCallback(
    (rawText: string): CritiqueReplyApplyResult => {
      const needsStart = critiqueState.phase !== 'running'
      const runId =
        critiqueState.phase === 'running' ? critiqueState.runId : createNonSecureContextUuid()
      const parsed = parseCritiqueStreamBlock(rawText, {
        runId,
        round: critiqueState.phase === 'running' ? critiqueState.activeRound : 1,
        scale: STUDIO_CRITIQUE_SCALE,
        threshold: STUDIO_CRITIQUE_THRESHOLD,
        maxRounds: STUDIO_CRITIQUE_MAX_ROUNDS,
        includeRunStarted: needsStart,
        finalize: true
      })
      if (!parsed.hasStructuredData) {
        toast.info(
          t(
            'ceruden.studio.critique.parseEmpty',
            'No 5-lane scores found in reply. Include lane scores (e.g. Designer: 8.5/10) or a JSON block.'
          )
        )
        return { applied: false, roundsParsed: 0, composite: null }
      }
      if (needsStart && critiqueState.phase !== 'idle') {
        dispatchCritique({ type: '__reset__' })
      }
      for (const action of parsed.actions) {
        dispatchCritique(action)
      }
      setCritiqueNotice(null)
      toast.success(
        t('ceruden.studio.critique.appliedScores', 'Applied 5-lane critique scores'),
        parsed.composite !== null
          ? {
              description: t(
                'ceruden.studio.critique.composite',
                'Composite {{score}} / {{scale}}',
                {
                  score: parsed.composite.toFixed(1),
                  scale: STUDIO_CRITIQUE_SCALE
                }
              )
            }
          : undefined
      )
      return { applied: true, roundsParsed: parsed.roundsParsed, composite: parsed.composite }
    },
    [critiqueState, t]
  )

  const interruptCritique = useCallback(() => {
    if (critiqueState.phase !== 'running') {
      return
    }
    const best = critiqueState.rounds.reduce<{ n: number; composite: number } | null>((acc, r) => {
      const c = r.composite
      return typeof c === 'number' && Number.isFinite(c) && (!acc || c > acc.composite)
        ? { n: r.n, composite: c }
        : acc
    }, null)
    dispatchCritique({
      type: 'interrupted',
      runId: critiqueState.runId,
      bestRound: best?.n ?? 0,
      composite: best?.composite ?? 0
    })
  }, [critiqueState])

  const resetCritique = useCallback(() => {
    setCritiqueNotice(null)
    dispatchCritique({ type: '__reset__' })
  }, [])

  const copyCritiqueBrief = useCallback(() => {
    void copyStudioText(buildCritiqueBrief()).then((ok) => {
      if (ok) {
        toast.success(t('perient.studio.action.copiedToClipboard', 'Copied to clipboard'))
      } else {
        toast.error(t('perient.studio.action.copyFailed', 'Could not copy to clipboard.'))
      }
    })
  }, [buildCritiqueBrief, t])

  const clearCritiqueNotice = useCallback(() => setCritiqueNotice(null), [])

  return {
    critiqueState,
    critiqueNotice,
    isStartingCritique,
    startCritique,
    applyCritiqueReply,
    interruptCritique,
    resetCritique,
    copyCritiqueBrief,
    clearCritiqueNotice
  }
}
