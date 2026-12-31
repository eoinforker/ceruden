import type React from 'react'
import { useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Circle, Flag, Mic, Send, Square, Video } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { runWithCleanup } from '@/lib/run-with-cleanup'
import {
  extractKeyframes,
  formatMotionBriefForAgent,
  type SelectedElementSnapshot
} from '../../../../shared/studio'
import {
  motionSessionReducer,
  startStudioSpeechCapture,
  type StudioSpeechController
} from './studio-speech-capture'

export type StudioMotionRecorderProps = {
  pageUrl: string
  selected: SelectedElementSnapshot | null
  onSendMotionBrief: (markdown: string) => Promise<boolean>
}

/** Narrated Voice + Pointer Motion Capture recorder with timeline scrub and agent dispatch. */
export function StudioMotionRecorder({
  pageUrl,
  selected,
  onSendMotionBrief
}: StudioMotionRecorderProps): React.JSX.Element {
  const t = useTranslate()
  const [session, dispatchSession] = useReducer(motionSessionReducer, null)
  const [narrationDraft, setNarrationDraft] = useState('')
  const [scrubIndex, setScrubIndex] = useState(0)
  const [voiceActive, setVoiceActive] = useState(false)
  const [sending, setSending] = useState(false)
  const speechRef = useRef<StudioSpeechController | null>(null)
  const selectedRef = useRef(selected)
  useLayoutEffect(() => {
    selectedRef.current = selected
  }, [selected])

  const isRecording = session?.status === 'recording'

  useEffect(() => {
    if (!isRecording) {
      return
    }
    const push = (ev: PointerEvent, kind: 'move' | 'click'): void => {
      const current = selectedRef.current
      dispatchSession({
        type: 'sample',
        x: ev.clientX,
        y: ev.clientY,
        selector: current?.selector ?? 'viewport',
        label: current?.label,
        kind,
        now: Date.now()
      })
    }
    const onMove = (ev: PointerEvent): void => push(ev, 'move')
    const onDown = (ev: PointerEvent): void => push(ev, 'click')
    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('pointerdown', onDown, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [isRecording])

  useEffect(() => () => speechRef.current?.stop(), [])

  const handleStart = (): void => {
    speechRef.current?.stop()
    speechRef.current = null
    dispatchSession({
      type: 'start',
      pageUrl,
      width: typeof window !== 'undefined' ? window.innerWidth : 1440,
      height: typeof window !== 'undefined' ? window.innerHeight : 900,
      now: Date.now()
    })
    setScrubIndex(0)
    const controller = startStudioSpeechCapture({
      onTranscript: (text) =>
        dispatchSession({ type: 'transcript', pageUrl, text, now: Date.now() }),
      onError: () => setVoiceActive(false)
    })
    speechRef.current = controller
    setVoiceActive(controller !== null)
  }

  const handleStop = (): void => {
    speechRef.current?.stop()
    speechRef.current = null
    setVoiceActive(false)
    dispatchSession({ type: 'stop', now: Date.now() })
  }

  const handleMarkGlitch = (): void => {
    const rect = selected?.rect
    dispatchSession({
      type: 'sample',
      x: rect ? Math.round(rect.x + rect.width / 2) : 0,
      y: rect ? Math.round(rect.y + rect.height / 2) : 0,
      selector: selected?.selector ?? 'body',
      label: selected?.label ?? 'UI glitch',
      kind: 'glitch',
      now: Date.now()
    })
  }

  const handleAddNarration = (ev: React.FormEvent): void => {
    ev.preventDefault()
    const clean = narrationDraft.trim()
    if (!clean) {
      return
    }
    dispatchSession({ type: 'transcript', pageUrl, text: clean, now: Date.now() })
    setNarrationDraft('')
  }

  const keyframes = useMemo(() => (session ? extractKeyframes(session) : []), [session])
  const clampedIndex = keyframes.length > 0 ? Math.min(scrubIndex, keyframes.length - 1) : 0
  const activeFrame = keyframes[clampedIndex] ?? null
  const brief = useMemo(() => (session ? formatMotionBriefForAgent(session) : ''), [session])

  const handleSend = async (): Promise<void> => {
    if (!brief || sending) {
      return
    }
    setSending(true)
    await runWithCleanup(
      async () => {
        await onSendMotionBrief(brief)
      },
      () => {
        setSending(false)
      }
    )
  }

  return (
    <div className="flex flex-col gap-2.5 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Video className="size-3.5 text-muted-foreground" />
          <span>{t('ceruden.studio.motion.title', 'Motion & Voice Capture')}</span>
        </div>
        <Badge variant={isRecording ? 'destructive' : 'compactMuted'}>
          {isRecording
            ? t('ceruden.studio.motion.recording', 'Recording')
            : t('ceruden.studio.motion.ready', 'Idle')}
        </Badge>
      </div>

      <p className="text-2xs text-muted-foreground">
        {t(
          'ceruden.studio.motion.subtitle',
          'Capture animated glitches with pointer coordinates and spoken narration, scrub keyframes, and send straight to your agent.'
        )}
      </p>

      <div className="flex items-center gap-1.5">
        {!isRecording ? (
          <Button
            type="button"
            variant="default"
            size="xs"
            className="flex-1"
            onClick={handleStart}
          >
            <Circle />
            <span>{t('ceruden.studio.motion.start', 'Start capture')}</span>
          </Button>
        ) : (
          <>
            <Button
              type="button"
              variant="destructive-chip"
              size="xs"
              className="flex-1"
              onClick={handleStop}
            >
              <Square />
              <span>{t('ceruden.studio.motion.stop', 'Stop')}</span>
            </Button>
            <Button type="button" variant="outline" size="xs" onClick={handleMarkGlitch}>
              <Flag />
              <span>{t('ceruden.studio.motion.markGlitch', 'Mark glitch')}</span>
            </Button>
          </>
        )}
      </div>

      {voiceActive ? (
        <div className="flex items-center gap-1.5 text-2xs text-status-success">
          <Mic className="size-3" />
          <span>{t('ceruden.studio.motion.micActive', 'Voice narration listening…')}</span>
        </div>
      ) : null}

      <form onSubmit={handleAddNarration} className="flex items-center gap-1">
        <input
          type="text"
          value={narrationDraft}
          onChange={(ev) => setNarrationDraft(ev.target.value)}
          placeholder={t(
            'ceruden.studio.motion.notePlaceholder',
            'Add narration note at current moment…'
          )}
          className="studio-input flex-1"
        />
        <Button type="submit" variant="outline" size="xs" disabled={!narrationDraft.trim()}>
          <span>{t('ceruden.studio.motion.addNote', 'Log')}</span>
        </Button>
      </form>

      {keyframes.length > 0 ? (
        <div className="flex flex-col gap-1.5 rounded-md border border-border bg-background p-2">
          <div className="flex items-center justify-between text-3xs text-muted-foreground">
            <span>
              {t('ceruden.studio.motion.keyframeProgress', 'Frame {{current}} / {{total}}', {
                current: clampedIndex + 1,
                total: keyframes.length
              })}
            </span>
            {activeFrame ? (
              <span className="font-mono tabular-nums">{`${(activeFrame.tMs / 1000).toFixed(2)}s`}</span>
            ) : null}
          </div>
          <input
            type="range"
            min={0}
            max={Math.max(0, keyframes.length - 1)}
            value={clampedIndex}
            aria-label={t('ceruden.studio.motion.scrubAria', 'Scrub captured keyframes')}
            onChange={(ev) => setScrubIndex(Number(ev.target.value))}
            className="h-1 w-full accent-primary"
          />
          {activeFrame ? (
            <div className="flex flex-col gap-0.5 text-2xs">
              <span className="truncate font-mono text-foreground">
                {`${activeFrame.selector} (${activeFrame.x}, ${activeFrame.y}) · ${activeFrame.reason}`}
              </span>
              {activeFrame.narration ? (
                <p className="text-muted-foreground">{`"${activeFrame.narration}"`}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}

      <Button
        type="button"
        variant="default"
        size="xs"
        className="w-full"
        disabled={!brief || sending}
        onClick={() => void handleSend()}
      >
        <Send />
        <span>{t('ceruden.studio.motion.sendBtn', 'Send motion brief to agent')}</span>
      </Button>
    </div>
  )
}
