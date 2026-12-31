import { useCallback, useEffect, useRef, useState } from 'react'
import { sendMessageToAgent } from '@/lib/agent-session/messaging/agent-message-send'
import type { NotesSendAgentTarget } from '@/lib/agent-session/messaging/notes-send-agent-targets'
import type { ActiveAgentNotesSendResult } from '@/lib/agent-session/messaging/terminal/active-agent-note-send-result'
import {
  createLivePageQueue,
  type LivePageDelivery,
  type LivePageQueue
} from '../../../../../shared/browser/page-recording/live-page-queue'
import {
  formatLivePageRecordingPrompt,
  type PageRecordingEntry
} from '../../../../../shared/browser/page-recording/page-recording-timeline'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { savePageRecordingFrame } from './save-page-recording-frame'
import type { PageRecordingController } from './use-page-recording'

const TICK_MS = 400

function deliveryOf({ status, code }: ActiveAgentNotesSendResult): LivePageDelivery {
  switch (status) {
    case 'sent':
      return 'sent'
    case 'unconfirmed':
    case 'partial-submit-failed':
      return 'unconfirmed'
    case 'status-unavailable':
      return code === 'runtime-timeout' || code === 'runtime-unverifiable' ? 'unconfirmed' : 'later'
    case 'permission':
    case 'approval-unseen':
    case 'not-ready':
      return 'later'
    case 'empty':
    case 'no-agent':
    case 'no-active-terminal':
    case 'not-writable':
    case 'host-update-required':
      return 'gone'
  }
}

export type LivePageSend = {
  target: NotesSendAgentTarget | null
  /** `needs-answer`: it is asking the user something first. `lost`: it went away mid-show. */
  state: 'off' | 'on' | 'waiting' | 'needs-answer' | 'lost'
  sentIds: ReadonlySet<string>
  /** The last message may not have arrived. */
  unconfirmed: boolean
  start: (target: NotesSendAgentTarget) => void
  stop: () => void
}

/** Sends what is said and clicked to one running agent, a message at each pause. */
export function useLivePageSend(
  worktreeId: string,
  recording: PageRecordingController
): LivePageSend {
  const [target, setTarget] = useState<NotesSendAgentTarget | null>(null)
  const [state, setState] = useState<LivePageSend['state']>('off')
  const [sentIds, setSentIds] = useState<ReadonlySet<string>>(new Set())
  const [unconfirmed, setUnconfirmed] = useState(false)
  const latest = useRef(recording)
  const deliverTo = useRef<NotesSendAgentTarget | null>(null)
  const queueRef = useRef<LivePageQueue | null>(null)
  const needsAnswer = useRef(false)
  const savedPaths = useRef(new Map<string, string>())

  useEffect(() => {
    latest.current = recording
  }, [recording])

  const deliver = useCallback(
    async (batch: PageRecordingEntry[], isFirst: boolean): Promise<LivePageDelivery> => {
      const to = deliverTo.current
      if (!to) {
        return 'later'
      }
      const paths = savedPaths.current
      const save = async (id: string, frame: Parameters<typeof savePageRecordingFrame>[2]) => {
        if (!paths.has(id)) {
          paths.set(id, await savePageRecordingFrame(worktreeId, id, frame))
        }
      }
      // A picture that can't be saved must not hold back the words.
      const pageId = `page-${batch[0].id}`
      try {
        let hasPicture = false
        for (const entry of batch) {
          if (entry.kind === 'click' && entry.frame) {
            hasPicture = true
            await save(entry.id, entry.frame)
          }
        }
        if (!hasPicture && !paths.has(pageId)) {
          const page = await latest.current.live.snapshot()
          if (page) {
            await save(pageId, page)
          }
        }
      } catch (error) {
        console.warn('Live show and tell could not save a picture:', error)
      }
      // Stop pressed while the picture was being taken.
      if (deliverTo.current !== to) {
        return 'later'
      }
      const prompt = formatLivePageRecordingPrompt(batch, paths, {
        isFirst,
        pagePath: paths.get(pageId) ?? null
      })
      try {
        const result = await sendMessageToAgent({ worktreeId, prompt, target: to.messageTarget })
        needsAnswer.current = result.status === 'permission' || result.status === 'approval-unseen'
        return deliveryOf(result)
      } catch (error) {
        console.error('Live show and tell lost track of a message:', error)
        return 'unconfirmed'
      }
    },
    [worktreeId]
  )

  const stop = useCallback(() => {
    deliverTo.current = null
    setTarget(null)
    setState('off')
  }, [])

  // Once recording ends, only what is unsent needs another look.
  const hasMore =
    recording.phase === 'recording' || recording.entries.some((entry) => !sentIds.has(entry.id))

  useEffect(() => {
    if (!target || !hasMore) {
      return
    }
    const queue = queueRef.current ?? createLivePageQueue(deliver)
    queueRef.current = queue
    const tick = (): void => {
      const { phase, entries, live } = latest.current
      if (phase !== 'recording' && phase !== 'review') {
        return
      }
      const speaking = phase === 'recording' && live.speaking()
      if (phase === 'recording' && !speaking) {
        live.collectSpoken()
      }
      void queue
        .pump(entries, { now: Date.now(), speaking, ending: phase === 'review' })
        ?.then((outcome) => {
          setSentIds(queue.sentIds())
          if (deliverTo.current !== target) {
            return
          }
          if (outcome === 'gone') {
            deliverTo.current = null
            setTarget(null)
            setState('lost')
            return
          }
          setState(outcome !== 'later' ? 'on' : needsAnswer.current ? 'needs-answer' : 'waiting')
          setUnconfirmed(outcome === 'unconfirmed')
        })
    }
    return installWindowVisibilityInterval({ run: tick, intervalMs: TICK_MS })
  }, [deliver, hasMore, target])

  useEffect(
    () => () => {
      deliverTo.current = null
    },
    []
  )

  return {
    target,
    state,
    sentIds,
    unconfirmed,
    start: useCallback((next) => {
      deliverTo.current = next
      setTarget(next)
      setState('on')
      setUnconfirmed(false)
    }, []),
    stop
  }
}
