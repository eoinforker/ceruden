import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore } from '@/store'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { claimDictationForRecording } from '@/components/dictation/dictation-recording-target'
import { dispatchDictationControl } from '@/components/dictation/dictation-control-events'
import { createNonSecureContextUuid } from '../../../../../shared/identifiers/non-secure-context-uuid'
import {
  addPageRecordingEntry,
  pageRecordingClickEntry,
  type PageRecordingEntry
} from '../../../../../shared/browser/page-recording/page-recording-timeline'
import {
  PAGE_RECORDING_LIMITS,
  type PageRecordingFrame
} from '../../../../../shared/browser/page-recording/page-recording-types'
import type { TimedPhrase } from '../../../../../shared/browser/page-recording/recording-phrase-tracker'
import { startRecordingPhraseClock } from './recording-phrase-clock'

export type PageRecordingPhase = 'starting' | 'recording' | 'finishing' | 'review' | 'failed'
/** `off`: voice isn't set up. `paused`: it is, but nothing is listening. */
export type PageRecordingVoice = 'off' | 'paused' | 'listening'

export type PageRecordingController = {
  phase: PageRecordingPhase
  voice: PageRecordingVoice
  startedAt: number
  durationMs: number
  entries: PageRecordingEntry[]
  /** Typed while reading back, for whatever wasn't said. */
  note: string
  setNote: (note: string) => void
  endFrame: PageRecordingFrame | null
  stop: () => void
  resumeVoice: () => void
  editPhrase: (id: string, text: string) => void
  removeEntry: (id: string) => void
  removeEndFrame: () => void
  /** For sending while still recording. */
  live: PageRecordingLiveFeed
}

export type PageRecordingLiveFeed = {
  speaking: () => boolean
  /** Lists phrases that are over now, instead of when their finished text lands. */
  collectSpoken: () => void
  /** Live words that aren't in the list yet. */
  unlisted: (tentative: string) => string
  snapshot: () => Promise<PageRecordingFrame | null>
}

const IDLE_LIVE_FEED: PageRecordingLiveFeed = {
  speaking: () => false,
  collectSpoken: () => {},
  unlisted: (tentative) => tentative,
  snapshot: () => Promise.resolve(null)
}

function isDictationIdle(): boolean {
  const { dictationState } = useAppStore.getState()
  return dictationState === 'idle' || dictationState === 'error'
}

/** Records from mount until stopped; unmounting drops whatever wasn't sent. */
export function usePageRecording(
  browserPageId: string,
  isActive: boolean
): PageRecordingController {
  const [phase, setPhase] = useState<PageRecordingPhase>('starting')
  const [startedAt, setStartedAt] = useState(() => Date.now())
  const [durationMs, setDurationMs] = useState(0)
  const [entries, setEntries] = useState<PageRecordingEntry[]>([])
  const [endFrame, setEndFrame] = useState<PageRecordingFrame | null>(null)
  const [note, setNote] = useState('')
  const [pageFinished, setPageFinished] = useState(false)
  const stopRef = useRef<() => void>(() => {})
  const feedRef = useRef(IDLE_LIVE_FEED)
  const voiceReady = useAppStoreKey('settings', (settings) =>
    Boolean(settings?.voice?.enabled && settings.voice.sttModel)
  )
  const dictationIdle = useAppStoreFields(
    ['dictationState'],
    (state) => state.dictationState === 'idle' || state.dictationState === 'error'
  )

  useEffect(() => {
    const recordingId = createNonSecureContextUuid()
    const args = { browserPageId, recordingId }
    const begunAt = Date.now()
    let live = true
    let stopped = false
    let releaseVoice: (() => void) | null = null
    const phrases = startRecordingPhraseClock()

    const addPhrases = (said: TimedPhrase[]): void => {
      const phraseEntries = said.map((phrase): PageRecordingEntry => ({
        id: createNonSecureContextUuid(),
        at: Math.max(0, phrase.at - begunAt),
        kind: 'phrase',
        text: phrase.text
      }))
      if (phraseEntries.length > 0) {
        setEntries((current) => phraseEntries.reduce(addPageRecordingEntry, current))
      }
    }
    feedRef.current = {
      speaking: phrases.speaking,
      collectSpoken: () => addPhrases(phrases.drain()),
      unlisted: phrases.unlisted,
      snapshot: () => window.api.browser.snapshotPageRecording(args).catch(() => null)
    }

    const finish = async (): Promise<void> => {
      if (stopped) {
        return
      }
      stopped = true
      setDurationMs(Date.now() - begunAt)
      setPhase('finishing')
      if (releaseVoice) {
        dispatchDictationControl('stop')
        releaseVoice()
      }
      const frame = await window.api.browser.stopPageRecording(args).catch(() => null)
      if (live) {
        setEndFrame(frame)
        setPageFinished(true)
      }
    }
    stopRef.current = () => void finish()

    const unsubscribe = window.api.browser.onPageRecording((event) => {
      if (event.recordingId !== recordingId) {
        return
      }
      if (event.kind === 'ended') {
        void finish()
        return
      }
      const entry = pageRecordingClickEntry(createNonSecureContextUuid(), begunAt, event.click)
      setEntries((current) => addPageRecordingEntry(current, entry))
    })

    void window.api.browser
      .startPageRecording(args)
      .catch(() => false)
      .then((started) => {
        if (!live) {
          return
        }
        if (!started) {
          setPhase('failed')
          return
        }
        setStartedAt(begunAt)
        setPhase('recording')
        // Words already going to a chat or terminal keep going there.
        if (isDictationIdle()) {
          releaseVoice = claimDictationForRecording({
            kind: 'recording',
            addPhrase: (text) => {
              if (!live) {
                return false
              }
              addPhrases(phrases.take(text, stopped))
              return true
            }
          })
          dispatchDictationControl('start')
        }
      })

    return () => {
      live = false
      feedRef.current = IDLE_LIVE_FEED
      unsubscribe()
      phrases.stop()
      if (!stopped) {
        void window.api.browser.stopPageRecording(args).catch(() => null)
        if (releaseVoice) {
          dispatchDictationControl('cancel')
        }
      }
      releaseVoice?.()
    }
  }, [browserPageId])

  useEffect(() => {
    if (phase !== 'recording') {
      return
    }
    const limit = window.setTimeout(() => stopRef.current(), PAGE_RECORDING_LIMITS.durationMs)
    return () => window.clearTimeout(limit)
  }, [phase])

  // The mic must not stay open for a page nobody can see being recorded.
  useEffect(() => {
    if (!isActive && phase === 'recording') {
      stopRef.current()
    }
  }, [isActive, phase])

  if (phase === 'finishing' && pageFinished && dictationIdle) {
    setPhase('review')
  }

  const update = useCallback(
    (change: (current: PageRecordingEntry[]) => PageRecordingEntry[]) => setEntries(change),
    []
  )

  const live = useMemo<PageRecordingLiveFeed>(
    () => ({
      speaking: () => feedRef.current.speaking(),
      collectSpoken: () => feedRef.current.collectSpoken(),
      unlisted: (tentative) => feedRef.current.unlisted(tentative),
      snapshot: () => feedRef.current.snapshot()
    }),
    []
  )

  return {
    phase,
    live,
    voice: !voiceReady ? 'off' : dictationIdle ? 'paused' : 'listening',
    startedAt,
    durationMs,
    entries,
    note,
    setNote,
    endFrame,
    stop: useCallback(() => stopRef.current(), []),
    resumeVoice: useCallback(() => dispatchDictationControl('start'), []),
    editPhrase: useCallback(
      (id, text) =>
        update((current) =>
          current.map((entry) =>
            entry.id === id && entry.kind === 'phrase' ? { ...entry, text } : entry
          )
        ),
      [update]
    ),
    removeEntry: useCallback(
      (id) => update((current) => current.filter((entry) => entry.id !== id)),
      [update]
    ),
    removeEndFrame: useCallback(() => setEndFrame(null), [])
  }
}
