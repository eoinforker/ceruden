// Adapted from nexu-io/open-design (Apache-2.0). Copyright 2026 Open Design contributors.
// Modified for Ceruden (2026): adapted to Electron webview / React 19 / Tailwind v4 tokens.
// See resources/licenses/open-design/LICENSE for full license text.

import type React from 'react'
import { useEffect, useState } from 'react'
import { Check, Copy, MessageSquarePlus, Pin, RotateCcw, Send, Trash2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import type { AnchorStatus, CommentAnchor, CommentThread } from '../../../../shared/studio'
import './studio.css'

export type AnchoredCommentsPanelProps = {
  threads: CommentThread[]
  activeThreadId: string | null
  anchorStatuses?: Readonly<Record<string, AnchorStatus>>
  draftAnchor: CommentAnchor | null
  onRequestNewPin: () => void
  onCancelDraft: () => void
  onCreateThread: (anchor: CommentAnchor, body: string) => void
  onSelectThread: (threadId: string) => void
  onAddReply: (threadId: string, body: string) => void
  onToggleResolved: (threadId: string) => void
  onDeleteThread: (threadId: string) => void
  onCopyOpenNotes: () => Promise<boolean> | boolean
}

function statusBadgeMeta(
  status: AnchorStatus | undefined,
  t: Translate
): { variant: 'success' | 'warning' | 'destructive'; text: string } {
  if (status === 'stale') {
    return { variant: 'warning', text: t('perient.studio.comments.statusMoved', 'Moved') }
  }
  if (status === 'lost') {
    return { variant: 'destructive', text: t('perient.studio.comments.statusLost', 'Lost') }
  }
  return { variant: 'success', text: t('perient.studio.comments.statusAnchored', 'Anchored') }
}

function CommentThreadCard({
  thread,
  active,
  status,
  onSelect,
  onAddReply,
  onToggleResolved,
  onDelete
}: {
  thread: CommentThread
  active: boolean
  status: AnchorStatus | undefined
  onSelect: () => void
  onAddReply: (body: string) => void
  onToggleResolved: () => void
  onDelete: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [replyText, setReplyText] = useState('')
  const badge = statusBadgeMeta(status, t)

  const submitReply = (): void => {
    const trimmed = replyText.trim()
    if (!trimmed) {
      return
    }
    onAddReply(trimmed)
    setReplyText('')
  }

  return (
    <article
      className="studio-thread-card flex cursor-pointer flex-col gap-2"
      data-active={active ? 'true' : 'false'}
      tabIndex={0}
      onClick={onSelect}
      onKeyDown={(event) => {
        if (event.target === event.currentTarget && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault()
          onSelect()
        }
      }}
    >
      <div className="flex items-center gap-1.5">
        <span className="studio-pin-badge">{`#${thread.number}`}</span>
        <span className="min-w-0 flex-1 truncate font-mono text-2xs text-muted-foreground">
          {thread.anchor.selector || thread.anchor.path}
        </span>
        <Badge variant={badge.variant} className="shrink-0">
          {badge.text}
        </Badge>
      </div>

      {thread.anchor.textQuote ? (
        <p className="studio-quote line-clamp-2">{thread.anchor.textQuote}</p>
      ) : null}

      <div className="flex flex-col gap-0.5">
        <span className="text-2xs font-semibold text-foreground">{thread.author}</span>
        <p className="text-xs leading-relaxed text-foreground">{thread.body}</p>
      </div>

      {thread.replies.length > 0 ? (
        <div className="flex flex-col gap-1.5 border-t border-border pt-2">
          {thread.replies.map((reply) => (
            <div key={reply.id} className="flex flex-col gap-0.5 pl-2">
              <span className="text-3xs font-semibold text-muted-foreground">{reply.author}</span>
              <p className="text-2xs leading-snug text-foreground">{reply.body}</p>
            </div>
          ))}
        </div>
      ) : null}

      <div
        className="flex items-center gap-1 border-t border-border pt-2"
        onClick={(event) => event.stopPropagation()}
      >
        <Input
          type="text"
          density="compact"
          className="min-w-0 flex-1"
          value={replyText}
          placeholder={t('perient.studio.comments.replyPlaceholder', 'Reply…')}
          aria-label={t('perient.studio.comments.replyAria', 'Reply to comment')}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              submitReply()
            }
          }}
          onChange={(event) => setReplyText(event.target.value)}
        />
        <Button
          type="button"
          variant="ghost-muted"
          size="icon-xs"
          disabled={!replyText.trim()}
          aria-label={t('perient.studio.comments.sendReply', 'Send reply')}
          onClick={submitReply}
        >
          <Send />
        </Button>
      </div>

      <div
        className="flex items-center justify-end gap-1"
        onClick={(event) => event.stopPropagation()}
      >
        <Button type="button" variant="ghost-muted" size="xs" onClick={onToggleResolved}>
          {thread.resolved ? <RotateCcw /> : <Check />}
          <span>
            {thread.resolved
              ? t('perient.studio.comments.reopen', 'Reopen')
              : t('perient.studio.comments.resolve', 'Resolve')}
          </span>
        </Button>
        <Button
          type="button"
          variant="ghost-muted-destructive"
          size="icon-xs"
          aria-label={t('perient.studio.comments.delete', 'Delete thread')}
          onClick={onDelete}
        >
          <Trash2 />
        </Button>
      </div>
    </article>
  )
}

export function AnchoredCommentsPanel({
  threads,
  activeThreadId,
  anchorStatuses,
  draftAnchor,
  onRequestNewPin,
  onCancelDraft,
  onCreateThread,
  onSelectThread,
  onAddReply,
  onToggleResolved,
  onDeleteThread,
  onCopyOpenNotes
}: AnchoredCommentsPanelProps): React.JSX.Element {
  const t = useTranslate()
  const [filter, setFilter] = useState<'open' | 'resolved'>('open')
  const [draftBody, setDraftBody] = useState('')
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    if (!copied) {
      return
    }
    const timer = window.setTimeout(() => setCopied(false), 1600)
    return () => window.clearTimeout(timer)
  }, [copied])

  const openThreads = threads.filter((thread) => !thread.resolved)
  const resolvedThreads = threads.filter((thread) => thread.resolved)
  const visible = (filter === 'open' ? openThreads : resolvedThreads)
    .slice()
    .sort((a, b) => a.number - b.number)

  const handlePost = (): void => {
    if (!draftAnchor || !draftBody.trim()) {
      return
    }
    onCreateThread(draftAnchor, draftBody.trim())
    setDraftBody('')
    setFilter('open')
  }

  const handleCopy = async (): Promise<void> => {
    const ok = await onCopyOpenNotes()
    if (ok) {
      setCopied(true)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
        <div
          className="studio-segment"
          role="group"
          aria-label={t('perient.studio.comments.filterGroupAria', 'Comment filter')}
        >
          <button
            type="button"
            className="studio-seg-btn"
            aria-pressed={filter === 'open'}
            onClick={() => setFilter('open')}
          >
            <span>{t('perient.studio.comments.filterOpen', 'Open')}</span>
            <span className="studio-count">{openThreads.length}</span>
          </button>
          <button
            type="button"
            className="studio-seg-btn"
            aria-pressed={filter === 'resolved'}
            onClick={() => setFilter('resolved')}
          >
            <span>{t('perient.studio.comments.filterResolved', 'Resolved')}</span>
            <span className="studio-count">{resolvedThreads.length}</span>
          </button>
        </div>
        <Button type="button" variant="outline" size="xs" onClick={onRequestNewPin}>
          <Pin />
          <span>{t('perient.studio.comments.pinNote', 'Pin note')}</span>
        </Button>
      </div>

      <ScrollArea className="min-h-0 flex-1">
        <div className="flex flex-col gap-2.5 p-3">
          {draftAnchor ? (
            <div className="studio-thread-card flex flex-col gap-2" data-active="true">
              <div className="flex items-center gap-1.5">
                <MessageSquarePlus className="size-3.5 shrink-0 text-primary" />
                <span className="truncate font-mono text-2xs text-foreground">
                  {draftAnchor.selector || draftAnchor.path}
                </span>
              </div>
              {draftAnchor.textQuote ? (
                <p className="studio-quote line-clamp-2">{draftAnchor.textQuote}</p>
              ) : null}
              <Textarea
                value={draftBody}
                rows={3}
                placeholder={t(
                  'perient.studio.comments.draftPlaceholder',
                  'Describe the visual or copy change…'
                )}
                aria-label={t('perient.studio.comments.draftAria', 'New anchored comment')}
                onChange={(event) => setDraftBody(event.target.value)}
              />
              <div className="flex items-center justify-end gap-1.5">
                <Button
                  type="button"
                  variant="ghost-muted"
                  size="xs"
                  onClick={() => {
                    setDraftBody('')
                    onCancelDraft()
                  }}
                >
                  <span>{t('perient.studio.comments.cancel', 'Cancel')}</span>
                </Button>
                <Button
                  type="button"
                  variant="default"
                  size="xs"
                  disabled={!draftBody.trim()}
                  onClick={handlePost}
                >
                  <span>{t('perient.studio.comments.post', 'Post note')}</span>
                </Button>
              </div>
            </div>
          ) : null}

          {visible.length === 0 && !draftAnchor ? (
            <div className="flex flex-col items-center gap-1.5 px-3 py-10 text-center">
              <p className="text-xs font-medium text-foreground">
                {filter === 'open'
                  ? t('perient.studio.comments.emptyOpenTitle', 'No open notes')
                  : t('perient.studio.comments.emptyResolvedTitle', 'No resolved notes')}
              </p>
              <p className="text-xs text-muted-foreground">
                {t(
                  'perient.studio.comments.emptyBody',
                  'Click any element on the page or press Pin note to drop an anchored thread.'
                )}
              </p>
            </div>
          ) : (
            visible.map((thread) => (
              <CommentThreadCard
                key={thread.id}
                thread={thread}
                active={thread.id === activeThreadId}
                status={anchorStatuses?.[thread.id] ?? thread.status}
                onSelect={() => onSelectThread(thread.id)}
                onAddReply={(body) => onAddReply(thread.id, body)}
                onToggleResolved={() => onToggleResolved(thread.id)}
                onDelete={() => onDeleteThread(thread.id)}
              />
            ))
          )}
        </div>
      </ScrollArea>

      <div className="studio-footer">
        <Button
          type="button"
          variant="default"
          size="xs"
          className="w-full"
          disabled={openThreads.length === 0}
          onClick={() => void handleCopy()}
        >
          {copied ? <Check /> : <Copy />}
          <span>
            {copied
              ? t('perient.studio.action.copied', 'Copied')
              : t('perient.studio.comments.copyOpen', 'Copy open notes for agent')}
          </span>
        </Button>
      </div>
    </div>
  )
}
