import { Check, MousePointerClick, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { ImeTextarea } from '@/lib/text-input/ime/ime-text-field'
import type { PageRecordingFrame } from '../../../../../shared/browser/page-recording/page-recording-types'
import {
  formatPageRecordingTime,
  pageRecordingClickLabel,
  type PageRecordingEntry
} from '../../../../../shared/browser/page-recording/page-recording-timeline'

const THUMBNAIL_ZOOM = 4

/** Centres the click in the thumbnail without showing past the picture's edges. */
function thumbnailZoom(point: { x: number; y: number }): React.CSSProperties {
  const offset = (at: number): number =>
    Math.min(1 - 1 / THUMBNAIL_ZOOM, Math.max(0, at - 0.5 / THUMBNAIL_ZOOM)) * 100
  return {
    transform: `scale(${THUMBNAIL_ZOOM}) translate(-${offset(point.x)}%, -${offset(point.y)}%)`
  }
}

function FramePicture({
  frame,
  alt,
  marker = true
}: {
  frame: PageRecordingFrame
  alt: string
  marker?: boolean
}) {
  return (
    <span className="relative block">
      <img src={frame.dataUrl} alt={alt} className="block w-full" draggable={false} />
      {marker && frame.point ? (
        <span
          aria-hidden
          className="absolute size-3 -translate-1/2 rounded-full border-2 border-background bg-foreground"
          style={{ left: `${frame.point.x * 100}%`, top: `${frame.point.y * 100}%` }}
        />
      ) : null}
    </span>
  )
}

function FrameThumbnail({ frame, alt }: { frame: PageRecordingFrame; alt: string }) {
  const t = useTranslate()
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={t('browser.showAndTell.enlargePicture', 'Enlarge: {{picture}}', {
            picture: alt
          })}
          className="h-9 w-14 shrink-0 cursor-pointer overflow-hidden rounded-sm border border-border outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {/* Zoomed to the click: a whole page is unreadable this small. */}
          <span
            className="block origin-top-left"
            style={frame.point ? thumbnailZoom(frame.point) : undefined}
          >
            <FramePicture frame={frame} alt="" marker={false} />
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent side="left" align="end" className="w-[min(40rem,70vw)]">
        <FramePicture frame={frame} alt={alt} />
      </PopoverContent>
    </Popover>
  )
}

function TimelineRow({
  time,
  sent = false,
  onRemove,
  children
}: {
  time: string
  sent?: boolean
  onRemove?: () => void
  children: React.ReactNode
}) {
  const t = useTranslate()
  const removeLabel = t('browser.showAndTell.removeEntry', 'Remove')
  return (
    <li className="group relative flex items-start gap-2 rounded-md px-2 py-1.5 text-xs focus-within:bg-accent hover:bg-accent">
      <span className="w-7 shrink-0 text-right leading-5 tabular-nums text-muted-foreground">
        {time}
      </span>
      {children}
      {sent ? (
        <Check
          role="img"
          aria-label={t('browser.showAndTell.live.sent', 'Sent')}
          className="mt-0.75 size-3.5 shrink-0 text-muted-foreground"
        />
      ) : null}
      {onRemove ? (
        <span className="absolute top-1 right-1 rounded-md bg-accent opacity-0 group-focus-within:opacity-100 group-hover:opacity-100">
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="icon-xs"
                variant="ghost-muted"
                aria-label={removeLabel}
                onClick={onRemove}
              >
                <X className="size-3.5" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={4}>
              {removeLabel}
            </TooltipContent>
          </Tooltip>
        </span>
      ) : null}
    </li>
  )
}

/** What was said and clicked, in order. Rows are editable once the recording is over. */
export function PageRecordingTimeline({
  entries,
  endFrame,
  endTime,
  sentIds,
  editing: editingAll
}: {
  entries: PageRecordingEntry[]
  endFrame: PageRecordingFrame | null
  endTime: string
  /** Already with an agent, so no longer editable. */
  sentIds: ReadonlySet<string>
  editing: {
    editPhrase: (id: string, text: string) => void
    removeEntry: (id: string) => void
    removeEndFrame: () => void
  } | null
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <ol className="flex flex-col">
      {entries.map((entry) => {
        const time = formatPageRecordingTime(entry.at)
        const sent = sentIds.has(entry.id)
        const editing = sent ? null : editingAll
        const onRemove = editing ? () => editing.removeEntry(entry.id) : undefined
        if (entry.kind === 'phrase') {
          return (
            <TimelineRow key={entry.id} time={time} sent={sent} onRemove={onRemove}>
              {editing ? (
                <ImeTextarea
                  value={entry.text}
                  rows={1}
                  aria-label={t('browser.showAndTell.phraseAt', 'What you said at {{time}}', {
                    time
                  })}
                  onChange={(event) => editing.editPhrase(entry.id, event.target.value)}
                  className="field-sizing-content min-w-0 flex-1 resize-none rounded-sm bg-transparent leading-5 text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
              ) : (
                <span className="min-w-0 flex-1 leading-5 text-foreground">{entry.text}</span>
              )}
            </TimelineRow>
          )
        }
        const label = pageRecordingClickLabel(entry.payload)
        const text = label
          ? t('browser.showAndTell.clickedLabel', 'Clicked {{label}}', { label })
          : t('browser.showAndTell.clickedPage', 'Clicked the page')
        return (
          <TimelineRow key={entry.id} time={time} sent={sent} onRemove={onRemove}>
            <span className="flex min-w-0 flex-1 items-start gap-1.5 text-muted-foreground">
              <MousePointerClick aria-hidden className="mt-0.75 size-3.5 shrink-0" />
              <span className="line-clamp-2 min-w-0 leading-5">{text}</span>
            </span>
            {entry.frame ? <FrameThumbnail frame={entry.frame} alt={text} /> : null}
          </TimelineRow>
        )
      })}
      {endFrame ? (
        <TimelineRow time={endTime} onRemove={editingAll?.removeEndFrame}>
          <span className="min-w-0 flex-1 leading-5 text-muted-foreground">
            {t('browser.showAndTell.endPicture', 'Where you left the page')}
          </span>
          <FrameThumbnail
            frame={endFrame}
            alt={t('browser.showAndTell.endPicture', 'Where you left the page')}
          />
        </TimelineRow>
      ) : null}
    </ol>
  )
}
