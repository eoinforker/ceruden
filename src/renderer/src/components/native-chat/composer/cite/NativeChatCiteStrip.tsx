import { BookmarkCheck, CheckCircle2, Layers, X } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { useWebTeamInviteReadOnly } from '@/web/pairing/web-team-invite-session'
import { formatNativeChatCitationChipLabel } from './native-chat-cite-serialize'
import {
  clearNativeChatCitations,
  removeNativeChatCitation,
  useNativeChatCitations
} from './native-chat-cite-store'
import type { NativeChatCitationKind } from './native-chat-cite-types'

function CitationKindIcon({ kind }: { kind: NativeChatCitationKind }): React.JSX.Element {
  if (kind === 'artifact') {
    return <Layers aria-hidden className="size-3 shrink-0" />
  }
  if (kind === 'task') {
    return <CheckCircle2 aria-hidden className="size-3 shrink-0" />
  }
  return <BookmarkCheck aria-hidden className="size-3 shrink-0" />
}

/** Compact, removable structured Cite chips rendered above the composer input. */
export function NativeChatCiteStrip({
  scopeKey,
  onDone,
  className
}: {
  scopeKey: string
  /** Returns focus to the message box after removing or clearing citations. */
  onDone?: () => void
  className?: string
}): React.JSX.Element | null {
  const t = useTranslate()
  const readOnly = useWebTeamInviteReadOnly()
  const citations = useNativeChatCitations(scopeKey)

  if (readOnly || citations.length === 0) {
    return null
  }

  return (
    <div
      role="group"
      data-native-chat-cite-strip=""
      aria-label={t('components.native-chat.cite.stripLabel', 'Cited context')}
      className={cn('mb-1.5 flex flex-wrap items-center gap-1.5 px-1 pt-0.5', className)}
    >
      {citations.map((citation) => {
        const chipLabel = formatNativeChatCitationChipLabel(citation, t)
        return (
          <span
            key={citation.id}
            data-native-chat-cite-chip={citation.kind}
            className="ceruden-cite-chip inline-flex max-w-64 items-center gap-1 rounded-full border py-0.5 pr-1 pl-2 text-2xs font-medium"
          >
            <CitationKindIcon kind={citation.kind} />
            <span className="min-w-0 truncate" title={chipLabel}>
              {chipLabel}
            </span>
            <button
              type="button"
              onClick={() => {
                removeNativeChatCitation(scopeKey, citation.id)
                onDone?.()
              }}
              aria-label={t('components.native-chat.cite.remove', 'Remove {{label}}', {
                label: chipLabel
              })}
              className="inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full opacity-75 transition-opacity hover:bg-foreground/10 hover:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <X aria-hidden className="size-2.5" />
            </button>
          </span>
        )
      })}
      {citations.length > 1 ? (
        <button
          type="button"
          onClick={() => {
            clearNativeChatCitations(scopeKey)
            onDone?.()
          }}
          className="cursor-pointer rounded-full px-1.5 py-0.5 text-2xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {t('components.native-chat.cite.clearAll', 'Clear all')}
        </button>
      ) : null}
    </div>
  )
}
