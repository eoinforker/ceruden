import { Check, Quote } from 'lucide-react'
import { cn } from '@/lib/class-names'
import { useTranslate } from '@/i18n/use-translate'
import { useWebTeamInviteReadOnly } from '@/web/pairing/web-team-invite-session'
import { addNativeChatCitation, isCiteShortcutEvent } from '../composer/cite/native-chat-cite-store'
import { NativeChatQuestionText } from './NativeChatQuestionText'
import { nativeChatQuestionOptionLabel } from '../../../../../shared/native-chat/input/questions/native-chat-question-option-label'

// Stable, so it runs when the preview opens rather than on every render; the option list is height-capped.
function revealPreview(element: HTMLDivElement | null): void {
  element?.scrollIntoView?.({ block: 'nearest' })
}

export function NativeChatQuestionOption({
  badge,
  label,
  description,
  preview,
  selected,
  disabled,
  onSelect,
  onEnter
}: {
  badge: string
  label: string
  description?: string
  /** Markdown shown under the row while it is selected. */
  preview?: string
  selected: boolean
  disabled: boolean
  onSelect: () => void
  /** Enter on the row: the card picks it, or confirms when it is the chosen single-select row. */
  onEnter: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const readOnly = useWebTeamInviteReadOnly()
  const { shown, recommended } = nativeChatQuestionOptionLabel(label)
  const canCite = !readOnly && !disabled
  const handleCite = (): void => {
    if (!canCite) {
      return
    }
    addNativeChatCitation({
      id: `option:${badge}:${shown}`,
      kind: 'option',
      title: shown,
      excerpt: description
    })
  }
  return (
    // The tile wraps the row and its preview, so the preview reads as part of the picked option.
    // One root whether or not the preview shows, so selecting never remounts the focused row.
    // Focus is an outline outside the tile and picked is a ring inside it, so a focused row never reads as picked.
    <div
      className={cn(
        'group/option relative rounded-[10px] outline-offset-2 outline-foreground/45 transition-colors has-[>button:focus-visible]:outline-2 has-[>button:focus-visible]:outline-solid',
        selected
          ? 'bg-accent text-accent-foreground ring-[1.5px] ring-inset ring-foreground/45'
          : 'bg-foreground/5 text-foreground has-[>button:hover]:bg-foreground/8'
      )}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={onSelect}
        // On the row, not the card's key hook, so Enter works when the card did not take focus;
        // preventDefault stops the native Enter click from toggling the row instead.
        onKeyDown={(event) => {
          if (canCite && isCiteShortcutEvent(event)) {
            event.preventDefault()
            handleCite()
            return
          }
          if (event.key !== 'Enter' || event.nativeEvent.isComposing) {
            return
          }
          event.preventDefault()
          if (
            !event.repeat &&
            !event.metaKey &&
            !event.ctrlKey &&
            !event.altKey &&
            !event.shiftKey
          ) {
            onEnter()
          }
        }}
        data-native-chat-question-option
        aria-pressed={selected}
        className="flex w-full items-start gap-2.5 rounded-[10px] px-3 py-2.5 pr-16 text-left focus-visible:outline-none disabled:pointer-events-none"
      >
        <span
          className={cn(
            'flex size-5.5 shrink-0 items-center justify-center rounded-md text-xs font-semibold',
            selected
              ? 'bg-primary text-primary-foreground'
              : 'bg-chat-composer-surface ring-1 ring-inset ring-question-option-border'
          )}
        >
          {selected ? <Check className="size-3.5" strokeWidth={3} /> : badge}
        </span>
        <span className="min-w-0">
          <span className="block break-words text-sm font-medium">
            {recommended ? <span className="sr-only">{label}</span> : null}
            <span aria-hidden={recommended || undefined}>{shown}</span>
            {recommended ? (
              <span
                aria-hidden
                data-native-chat-question-recommended
                className="ml-1.5 inline-block rounded-full bg-status-success/16 px-1.5 align-[1px] text-2xs leading-4 font-semibold whitespace-nowrap text-status-success"
              >
                {t('components.native-chat.question.recommended', 'Recommended')}
              </span>
            ) : null}
          </span>
          {description ? (
            <span className="mt-px block whitespace-pre-wrap break-words text-[length:calc(var(--text-sm)*13/14)] leading-snug text-muted-foreground">
              {description}
            </span>
          ) : null}
        </span>
      </button>
      {/* Indented to the label column (padding + badge + gap) and pulled up against the description. */}
      {preview && selected ? (
        <div
          ref={revealPreview}
          className="-mt-2 mr-3 mb-2.5 ml-[calc(var(--spacing)*11)] max-h-56 overflow-auto rounded-md bg-chat-code-surface px-2.5 py-2 text-chat-foreground scrollbar-sleek"
        >
          {/* Agents also send unfenced ASCII mockups: paragraphs keep their spaces and line breaks,
              and the newline already breaks the line, so the pipeline's <br> is dropped. */}
          <NativeChatQuestionText
            content={preview}
            className="font-mono text-chat-code leading-snug [&_p]:whitespace-pre-wrap [&_p_br]:hidden"
          />
        </div>
      ) : null}
      {canCite ? (
        <button
          type="button"
          onClick={handleCite}
          aria-label={t('components.native-chat.cite.citeOptionNumber', 'Cite option {{number}}', {
            number: badge
          })}
          title={t('components.native-chat.cite.citeOption', 'Cite option {{label}}', {
            label: shown
          })}
          className="absolute top-2 right-2 inline-flex cursor-pointer items-center gap-1 rounded-md border border-border/70 bg-background/85 px-1.5 py-0.5 text-2xs font-medium text-muted-foreground opacity-0 transition-opacity group-focus-within/option:opacity-100 group-hover/option:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Quote aria-hidden className="size-2.5" />
          <span>{t('components.native-chat.cite.button', 'Cite')}</span>
        </button>
      ) : null}
    </div>
  )
}
