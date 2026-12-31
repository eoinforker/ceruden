import { useEffect, useRef, useState } from 'react'
import { Mic, Send, Square } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { DictationGrapes } from '@/components/dictation/DictationGrapes'
import { useDictationMeter } from '@/components/dictation/dictation-meter-store'
import { openVoiceSettings } from '@/components/dictation/dictation-toasts'
import { ImeTextarea } from '@/lib/text-input/ime/ime-text-field'
import { useTranslate } from '@/i18n/use-translate'
import { installWindowVisibilityInterval } from '@/lib/window-activity/window-visibility-interval'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { formatPageRecordingTime } from '../../../../../shared/browser/page-recording/page-recording-timeline'
import { preventAgentSendTargetOutsideDismiss } from '../annotate/delivery/prevent-agent-send-target-outside-dismiss'
import { LiveSendStatus, type ShowAndTellLive } from './LiveSendStatus'
import { PageRecordingTimeline } from './PageRecordingTimeline'
import type { PageRecordingController } from './use-page-recording'

function RecordingClock({ startedAt }: { startedAt: number }) {
  const [now, setNow] = useState(startedAt)
  useEffect(
    () => installWindowVisibilityInterval({ run: () => setNow(Date.now()), intervalMs: 250 }),
    []
  )
  return <>{formatPageRecordingTime(Math.max(0, now - startedAt))}</>
}

function VoiceMeter() {
  const { level } = useDictationMeter()
  return <DictationGrapes level={level} active className="text-muted-foreground" />
}

function LiveWords({ unlisted }: { unlisted: (tentative: string) => string }) {
  const tentative = unlisted(useAppStoreKey('liveText', (text) => text.tentative))
  return tentative ? (
    <p className="px-2 py-1.5 pl-11 text-xs leading-5 text-muted-foreground">{tentative}</p>
  ) : null
}

function VoiceNotice({ recording }: { recording: PageRecordingController }) {
  const t = useTranslate()
  if (recording.voice === 'listening') {
    return null
  }
  const off = recording.voice === 'off'
  return (
    <div className="flex items-center gap-2 border-t border-border px-3 py-2 text-xs text-muted-foreground">
      <span className="min-w-0 flex-1">
        {off
          ? t('browser.showAndTell.voiceOff', 'Voice is off, so this records clicks only.')
          : t('browser.showAndTell.voicePaused', 'Not listening. Clicks are still recorded.')}
      </span>
      <Button size="xs" variant="ghost" onClick={off ? openVoiceSettings : recording.resumeVoice}>
        <Mic className="size-3.5" />
        {off
          ? t('browser.showAndTell.setUpVoice', 'Set up voice')
          : t('browser.showAndTell.listen', 'Listen')}
      </Button>
    </div>
  )
}

export type ShowAndTellSend = {
  open: boolean
  preparing: boolean
  onOpenChange: (open: boolean) => void
  menu: React.ReactNode
}

export function ShowAndTellCardView({
  recording,
  live,
  send,
  onClose
}: {
  recording: PageRecordingController
  live: ShowAndTellLive
  send: ShowAndTellSend
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { phase, entries, endFrame } = recording
  const listRef = useRef<HTMLDivElement>(null)
  const isLive = phase === 'starting' || phase === 'recording'
  const isEmpty = entries.length === 0
  const allSent = entries.every((entry) => live.sentIds.has(entry.id))
  // Once everything went out live there is nothing left to read back.
  const reading = phase === 'review' && !live.agent && (live.sentIds.size === 0 || !allSent)
  const stopLive = Boolean(live.agent) && (isLive || !allSent)

  useEffect(() => {
    if (isLive) {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
    }
  }, [entries.length, isLive])

  return (
    <section
      aria-label={t('browser.showAndTell.title', 'Show and tell')}
      className="pointer-events-auto absolute right-3 bottom-3 z-30 flex max-h-[min(28rem,70%)] w-[min(20rem,calc(100%-1.5rem))] flex-col overflow-hidden rounded-lg border border-border bg-popover text-popover-foreground shadow-floating"
    >
      <header className="flex h-10 shrink-0 items-center gap-2 pr-2 pl-3">
        {isLive ? (
          <span
            aria-hidden
            className="size-2 shrink-0 animate-pulse rounded-full bg-destructive motion-reduce:animate-none"
          />
        ) : null}
        <span className="truncate text-sm font-medium">
          {isLive
            ? live.agent
              ? t('browser.showAndTell.live.title', 'Live')
              : t('browser.showAndTell.recording', 'Recording')
            : t('browser.showAndTell.title', 'Show and tell')}
        </span>
        {phase === 'failed' ? null : (
          <span className="text-xs tabular-nums text-muted-foreground">
            {phase === 'recording' ? (
              <RecordingClock startedAt={recording.startedAt} />
            ) : (
              formatPageRecordingTime(recording.durationMs)
            )}
          </span>
        )}
        <span className="ml-auto flex items-center gap-1.5">
          {phase === 'recording' && recording.voice === 'listening' ? <VoiceMeter /> : null}
          {phase === 'finishing' ? <LoadingSpinner className="size-3.5" /> : null}
          {isLive ? (
            <Button size="xs" disabled={phase === 'starting'} onClick={recording.stop}>
              <Square className="size-3 fill-current" />
              {t('browser.showAndTell.stop', 'Stop')}
            </Button>
          ) : null}
        </span>
      </header>
      <div
        ref={listRef}
        className="scrollbar-sleek min-h-0 flex-1 overflow-auto border-t border-border p-1.5"
      >
        {phase === 'failed' ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            {t(
              'browser.showAndTell.failed',
              "This page can't be recorded. Reload it, then try again."
            )}
          </p>
        ) : isEmpty && phase !== 'finishing' ? (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            {isLive
              ? recording.voice === 'off'
                ? t('browser.showAndTell.clicksOnlyHint', 'Use the page as you normally would.')
                : t(
                    'browser.showAndTell.recordingHint',
                    'Use the page as you normally would. Talk through what is wrong and click on it.'
                  )
              : t('browser.showAndTell.nothingRecorded', 'No words or clicks were recorded.')}
          </p>
        ) : null}
        <PageRecordingTimeline
          entries={entries}
          endFrame={reading ? endFrame : null}
          sentIds={live.sentIds}
          endTime={formatPageRecordingTime(recording.durationMs)}
          editing={reading ? recording : null}
        />
        {phase === 'recording' && recording.voice === 'listening' ? (
          // Keyed: a newly listed phrase must leave here though the live words did not change.
          <LiveWords key={entries.length} unlisted={recording.live.unlisted} />
        ) : null}
      </div>
      {phase === 'recording' ? <VoiceNotice recording={recording} /> : null}
      {reading ? (
        <ImeTextarea
          value={recording.note}
          rows={1}
          aria-label={t('browser.showAndTell.note', 'Add anything you missed')}
          placeholder={t('browser.showAndTell.note', 'Add anything you missed')}
          onChange={(event) => recording.setNote(event.target.value)}
          className="field-sizing-content max-h-24 shrink-0 resize-none border-t border-border bg-transparent px-3 py-2 text-xs leading-5 outline-none placeholder:text-muted-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:ring-inset"
        />
      ) : null}
      <footer className="flex shrink-0 items-center gap-1.5 border-t border-border py-2 pr-2 pl-3">
        <span className="min-w-0 flex-1 text-xs text-muted-foreground">
          {phase === 'failed' ? null : (
            <LiveSendStatus
              live={live}
              recording={isLive || phase === 'finishing'}
              allSent={allSent}
            />
          )}
        </span>
        {phase === 'recording' && !live.agent ? live.menu : null}
        {stopLive ? (
          <Button size="xs" variant="ghost" onClick={live.onStop}>
            {t('browser.showAndTell.live.stop', 'Stop sending')}
          </Button>
        ) : (
          <Button size="xs" variant="ghost" onClick={onClose}>
            {phase === 'failed' || (phase === 'review' && !reading)
              ? t('browser.showAndTell.close', 'Close')
              : t('browser.showAndTell.discard', 'Discard')}
          </Button>
        )}
        {reading ? (
          <DropdownMenu modal={false} open={send.open} onOpenChange={send.onOpenChange}>
            <DropdownMenuTrigger asChild>
              <Button
                size="xs"
                disabled={((isEmpty || allSent) && !recording.note.trim()) || send.preparing}
              >
                {send.preparing ? (
                  <LoadingSpinner className="size-3.5" />
                ) : (
                  <Send className="size-3.5" />
                )}
                {t('browser.showAndTell.send', 'Send to agent')}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent
              side="top"
              align="end"
              className="min-w-[180px]"
              onInteractOutside={preventAgentSendTargetOutsideDismiss}
              onPointerDownOutside={preventAgentSendTargetOutsideDismiss}
            >
              {send.menu}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </footer>
    </section>
  )
}
