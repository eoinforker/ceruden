import { useState } from 'react'
import { Check, Link2, Quote } from 'lucide-react'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useWebTeamInviteReadOnly } from '@/web/pairing/web-team-invite-session'
import {
  addNativeChatCitation,
  isCiteShortcutEvent
} from '@/components/native-chat/composer/cite/native-chat-cite-store'
import { copyArtifactLink } from './artifact-link-actions'
import { VisualArtifactKindIcon, VisualArtifactThumbnail } from './VisualArtifactThumbnail'
import {
  formatVisualArtifactRelativeTime,
  visualArtifactKindLabel,
  type VisualArtifactItem
} from './visual-artifact-model'

export type VisualArtifactCardProps = {
  readonly item: VisualArtifactItem
  readonly nowMs: number
  readonly selected?: boolean
  readonly onOpen: (item: VisualArtifactItem) => void
  readonly onCite?: (item: VisualArtifactItem) => void
  readonly onCopyLink?: (shareUrl: string) => Promise<boolean> | void
}

export function VisualArtifactCard({
  item,
  nowMs,
  selected = false,
  onOpen,
  onCite,
  onCopyLink
}: VisualArtifactCardProps): React.JSX.Element {
  const t = useTranslate()
  const intlLocale = useIntlLocale()
  const readOnly = useWebTeamInviteReadOnly()
  const [copied, setCopied] = useState(false)
  const kindLabel = visualArtifactKindLabel(item.kind, t)
  const updatedLabel = formatVisualArtifactRelativeTime(item.updatedAt, nowMs, t, intlLocale)

  const handleCite = (): void => {
    if (readOnly) {
      return
    }
    if (onCite) {
      onCite(item)
      return
    }
    addNativeChatCitation({
      id: `artifact:${item.slug}`,
      kind: 'artifact',
      title: item.title,
      subtitle: kindLabel,
      url: item.shareUrl,
      excerpt: item.previewText,
      sourceId: item.slug
    })
  }

  const handleCopy = (): void => {
    if (!item.shareUrl) {
      return
    }
    const shareUrl = item.shareUrl
    const action = onCopyLink ? onCopyLink(shareUrl) : copyArtifactLink(shareUrl)
    void Promise.resolve(action).then((ok) => {
      if (ok !== false) {
        setCopied(true)
      }
    })
  }

  return (
    <article
      data-visual-artifact-card={item.slug}
      data-selected={selected ? 'true' : undefined}
      onKeyDown={(event) => {
        if (!readOnly && isCiteShortcutEvent(event)) {
          event.preventDefault()
          handleCite()
        }
      }}
      className={cn(
        'ceruden-calm-card group/artifact-card flex min-w-0 flex-col overflow-hidden rounded-xl border transition-colors',
        selected && 'ring-2 ring-primary/50'
      )}
    >
      <button
        type="button"
        onClick={() => onOpen(item)}
        aria-label={t('artifacts.gallery.openItem', 'Preview {{title}}', { title: item.title })}
        className="relative aspect-[16/10] w-full cursor-pointer overflow-hidden border-b border-border/60 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset"
      >
        <VisualArtifactThumbnail item={item} />
        <span className="pointer-events-none absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-full border border-border/70 bg-background/85 px-1.5 py-0.5 text-3xs font-medium text-foreground backdrop-blur-xs">
          <VisualArtifactKindIcon kind={item.kind} />
          <span>{kindLabel}</span>
        </span>
      </button>

      <div className="flex min-w-0 flex-1 flex-col gap-1.5 p-2">
        <button
          type="button"
          onClick={() => onOpen(item)}
          className="min-w-0 cursor-pointer text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <p className="truncate text-xs font-medium text-foreground" title={item.title}>
            {item.title}
          </p>
          <p className="truncate text-3xs text-muted-foreground">{updatedLabel}</p>
        </button>

        <div className="mt-auto flex items-center justify-between gap-1 pt-0.5">
          {item.shareUrl ? (
            <button
              type="button"
              onClick={handleCopy}
              aria-label={t('artifacts.gallery.copyShareLink', 'Copy link for {{title}}', {
                title: item.title
              })}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-border/70 bg-background px-1.5 text-3xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {copied ? (
                <Check aria-hidden className="size-2.5 text-status-success" />
              ) : (
                <Link2 aria-hidden className="size-2.5" />
              )}
              <span>
                {copied
                  ? t('artifacts.gallery.copied', 'Copied')
                  : t('artifacts.gallery.share', 'Copy link')}
              </span>
            </button>
          ) : (
            <span />
          )}

          {!readOnly ? (
            <button
              type="button"
              onClick={handleCite}
              aria-label={t('artifacts.gallery.citeItem', 'Cite {{title}}', { title: item.title })}
              className="inline-flex h-6 cursor-pointer items-center gap-1 rounded-md border border-border/70 bg-background px-1.5 text-3xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <Quote aria-hidden className="size-2.5" />
              <span>{t('components.native-chat.cite.button', 'Cite')}</span>
            </button>
          ) : null}
        </div>
      </div>
    </article>
  )
}
