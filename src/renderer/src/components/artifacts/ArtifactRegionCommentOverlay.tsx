import { useCallback, useEffect, useRef, useState } from 'react'
import { Check, CheckCircle2, Pencil, RotateCcw, Send, Trash2, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { runWithCleanup } from '@/lib/run-with-cleanup'
import {
  createRegionComment,
  deleteRegionComment,
  formatArtifactRegionCommentsForAgent,
  normalizeRegionRect,
  toggleRegionCommentStatus,
  updateRegionCommentNote,
  type ArtifactRegionComment,
  type ArtifactRegionDraft,
  type ArtifactRegionKind
} from './artifact-region-comments'

type DragAnchor = {
  readonly startX: number
  readonly startY: number
  readonly draft: ArtifactRegionDraft
}

export type ArtifactRegionCommentOverlayProps = {
  readonly comments: readonly ArtifactRegionComment[]
  readonly onChange: (next: ArtifactRegionComment[]) => void
  readonly active: boolean
  readonly artifactTitle?: string
  readonly artifactUrl?: string
  readonly artifactKind?: ArtifactRegionKind
  readonly onSendToAgent?: (
    prompt: string,
    comments: readonly ArtifactRegionComment[]
  ) => void | Promise<void>
  readonly className?: string
}

function toPct(
  event: React.PointerEvent<HTMLDivElement>,
  el: HTMLDivElement | null
): { x: number; y: number } | null {
  const rect = el?.getBoundingClientRect()
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return null
  }
  return {
    x: ((event.clientX - rect.left) / rect.width) * 100,
    y: ((event.clientY - rect.top) / rect.height) * 100
  }
}

function boxStyle(rect: ArtifactRegionDraft): React.CSSProperties {
  return {
    left: `${rect.xPct}%`,
    top: `${rect.yPct}%`,
    width: `${rect.wPct}%`,
    height: `${rect.hPct}%`
  }
}

export function ArtifactRegionCommentOverlay({
  comments,
  onChange,
  active,
  artifactTitle,
  artifactUrl,
  artifactKind,
  onSendToAgent,
  className
}: ArtifactRegionCommentOverlayProps): React.JSX.Element | null {
  const t = useTranslate()
  const layerRef = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<DragAnchor | null>(null)
  const [pendingDraft, setPendingDraft] = useState<ArtifactRegionDraft | null>(null)
  const [draftNote, setDraftNote] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editingNote, setEditingNote] = useState('')
  const [sending, setSending] = useState(false)
  const [sentDone, setSentDone] = useState(false)

  useEffect(() => {
    if (!sentDone) {
      return
    }
    const timer = window.setTimeout(() => setSentDone(false), 1800)
    return () => window.clearTimeout(timer)
  }, [sentDone])

  const openCount = comments.filter((item) => item.status === 'open').length

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLDivElement>): void => {
      if (!active || event.button !== 0 || event.target !== event.currentTarget) {
        return
      }
      const pt = toPct(event, layerRef.current)
      if (!pt) {
        return
      }
      setSelectedId(null)
      setPendingDraft(null)
      setDrag({ startX: pt.x, startY: pt.y, draft: normalizeRegionRect(pt.x, pt.y, pt.x, pt.y) })
      event.currentTarget.setPointerCapture?.(event.pointerId)
    },
    [active]
  )

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLDivElement>): void => {
      if (!drag) {
        return
      }
      const pt = toPct(event, layerRef.current)
      if (!pt) {
        return
      }
      setDrag((c) =>
        c ? { ...c, draft: normalizeRegionRect(c.startX, c.startY, pt.x, pt.y) } : null
      )
    },
    [drag]
  )

  const onPointerUp = useCallback(
    (event: React.PointerEvent<HTMLDivElement>): void => {
      if (!drag) {
        return
      }
      event.currentTarget.releasePointerCapture?.(event.pointerId)
      setPendingDraft(drag.draft)
      setDraftNote('')
      setDrag(null)
    },
    [drag]
  )

  const commitDraft = useCallback((): void => {
    if (!pendingDraft || !draftNote.trim()) {
      return
    }
    const next = createRegionComment(comments, pendingDraft, draftNote)
    onChange(next)
    setSelectedId(next.at(-1)?.id ?? null)
    setPendingDraft(null)
    setDraftNote('')
  }, [comments, draftNote, onChange, pendingDraft])

  const commitEdit = useCallback((): void => {
    if (!editingId || !editingNote.trim()) {
      return
    }
    onChange(updateRegionCommentNote(comments, editingId, editingNote))
    setEditingId(null)
    setEditingNote('')
  }, [comments, editingId, editingNote, onChange])

  const handleSendAll = useCallback(async (): Promise<void> => {
    const prompt = formatArtifactRegionCommentsForAgent(comments, {
      artifactTitle,
      artifactUrl,
      artifactKind
    })
    if (!prompt || sending) {
      return
    }
    setSending(true)
    await runWithCleanup(
      async () => {
        if (onSendToAgent) {
          await onSendToAgent(prompt, comments)
        } else if (typeof navigator !== 'undefined' && navigator.clipboard) {
          await navigator.clipboard.writeText(prompt)
        }
        setSentDone(true)
      },
      () => {
        setSending(false)
      }
    )
  }, [artifactKind, artifactTitle, artifactUrl, comments, onSendToAgent, sending])

  if (!active && comments.length === 0) {
    return null
  }

  return (
    <div
      ref={layerRef}
      data-ceruden-region-overlay=""
      aria-label={t('ceruden.artifacts.regionOverlay', 'Artifact region annotations')}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      className={cn(
        'absolute inset-0 z-20 select-none',
        active ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none',
        className
      )}
    >
      {drag ? (
        <div
          data-ceruden-region-drag=""
          style={boxStyle(drag.draft)}
          className="pointer-events-none absolute rounded-md border-2 border-dashed border-primary bg-primary/15"
        />
      ) : null}

      {comments.map((comment, idx) => {
        const isSelected = selectedId === comment.id
        const isResolved = comment.status === 'resolved'
        const isEditing = editingId === comment.id
        return (
          <div
            key={comment.id}
            data-ceruden-region-pin={comment.id}
            style={boxStyle(comment)}
            className={cn(
              'group pointer-events-auto absolute rounded-md border-2 transition-colors',
              isResolved ? 'border-muted-foreground/50 bg-muted/20' : 'border-primary bg-primary/10'
            )}
          >
            <button
              type="button"
              onClick={() => setSelectedId((curr) => (curr === comment.id ? null : comment.id))}
              aria-label={t('ceruden.artifacts.selectPin', 'Select pinned region {{index}}', {
                index: idx + 1
              })}
              className={cn(
                'absolute -top-3 -left-3 flex size-6 cursor-pointer items-center justify-center rounded-full border text-xs font-semibold shadow-xs transition-transform hover:scale-105 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                isResolved
                  ? 'border-border bg-muted text-muted-foreground'
                  : 'border-background bg-primary text-primary-foreground'
              )}
            >
              {idx + 1}
            </button>
            {isSelected ? (
              <div className="absolute top-full left-0 z-30 mt-1.5 w-64 space-y-2 rounded-lg border border-border bg-popover p-2.5 text-popover-foreground shadow-lg">
                <div className="flex items-center justify-between gap-1.5">
                  <Badge variant={isResolved ? 'compactMuted' : 'default'}>
                    {isResolved
                      ? t('ceruden.artifacts.pinResolved', 'Resolved')
                      : t('ceruden.artifacts.pinOpen', 'Pin #{{index}}', { index: idx + 1 })}
                  </Badge>
                  <div className="flex items-center gap-0.5">
                    <Button
                      type="button"
                      variant="ghost-muted"
                      size="icon-xs"
                      aria-label={t('ceruden.artifacts.editPin', 'Edit comment')}
                      onClick={() => {
                        setEditingId(comment.id)
                        setEditingNote(comment.note)
                      }}
                    >
                      <Pencil />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost-muted"
                      size="icon-xs"
                      aria-label={
                        isResolved
                          ? t('ceruden.artifacts.reopenPin', 'Reopen comment')
                          : t('ceruden.artifacts.resolvePin', 'Resolve comment')
                      }
                      onClick={() => onChange(toggleRegionCommentStatus(comments, comment.id))}
                    >
                      {isResolved ? <RotateCcw /> : <CheckCircle2 />}
                    </Button>
                    <Button
                      type="button"
                      variant="ghost-muted-destructive"
                      size="icon-xs"
                      aria-label={t('ceruden.artifacts.deletePin', 'Delete comment')}
                      onClick={() => {
                        onChange(deleteRegionComment(comments, comment.id))
                        setSelectedId(null)
                      }}
                    >
                      <Trash2 />
                    </Button>
                  </div>
                </div>
                {isEditing ? (
                  <div className="flex items-center gap-1.5">
                    <Input
                      density="compact"
                      value={editingNote}
                      onChange={(e) => setEditingNote(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                          commitEdit()
                        } else if (e.key === 'Escape') {
                          setEditingId(null)
                        }
                      }}
                    />
                    <Button type="button" size="xs" onClick={commitEdit}>
                      {t('ceruden.common.save', 'Save')}
                    </Button>
                  </div>
                ) : (
                  <p className="select-text text-xs leading-relaxed text-foreground">
                    {comment.note}
                  </p>
                )}
              </div>
            ) : (
              <div className="pointer-events-none absolute top-full left-0 z-30 mt-1 hidden max-w-56 truncate rounded-md border border-border bg-popover px-2 py-1 text-xs text-popover-foreground shadow-md group-hover:block">
                {comment.note}
              </div>
            )}
          </div>
        )
      })}

      {pendingDraft ? (
        <div
          style={{
            left: `${Math.min(pendingDraft.xPct, 65)}%`,
            top: `${Math.min(pendingDraft.yPct + pendingDraft.hPct, 78)}%`
          }}
          className="pointer-events-auto absolute z-30 mt-1.5 w-64 space-y-2 rounded-lg border border-primary/50 bg-popover p-2.5 text-popover-foreground shadow-lg"
        >
          <p className="text-xs font-medium text-foreground">
            {t('ceruden.artifacts.newPinPrompt', 'Pin region feedback')}
          </p>
          <Input
            density="compact"
            autoFocus
            value={draftNote}
            placeholder={t('ceruden.artifacts.notePlaceholder', 'Describe what to change here…')}
            onChange={(e) => setDraftNote(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                commitDraft()
              } else if (e.key === 'Escape') {
                setPendingDraft(null)
              }
            }}
          />
          <div className="flex items-center justify-end gap-1.5">
            <Button type="button" variant="ghost" size="xs" onClick={() => setPendingDraft(null)}>
              <X />
              <span>{t('ceruden.common.cancel', 'Cancel')}</span>
            </Button>
            <Button type="button" size="xs" disabled={!draftNote.trim()} onClick={commitDraft}>
              {t('ceruden.artifacts.addPin', 'Add pin')}
            </Button>
          </div>
        </div>
      ) : null}

      <div className="pointer-events-auto absolute right-3 bottom-3 z-30 flex items-center gap-2 rounded-lg border border-border bg-popover/95 px-2.5 py-1.5 text-xs text-popover-foreground shadow-md backdrop-blur-sm">
        <span className="text-muted-foreground">
          {active && openCount === 0
            ? t('ceruden.artifacts.dragHint', 'Drag to box a region')
            : t('ceruden.artifacts.openPinsCount', '{{count}} open pins', { count: openCount })}
        </span>
        {openCount > 0 ? (
          <Button type="button" size="xs" disabled={sending} onClick={() => void handleSendAll()}>
            {sentDone ? <Check /> : <Send />}
            <span>
              {sentDone
                ? t('ceruden.artifacts.sentToAgent', 'Sent')
                : t('ceruden.artifacts.sendAllPins', 'Send all pins to agent')}
            </span>
          </Button>
        ) : null}
      </div>
    </div>
  )
}
