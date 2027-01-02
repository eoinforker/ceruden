import { Button } from '@/components/ui/button'
import { translate } from '@/i18n/i18n'

export const CONFIRM_LABEL = {
  submit: () => translate('components.native-chat.question.send', 'Submit'),
  next: () => translate('components.native-chat.question.next', 'Next'),
  skip: () => translate('components.native-chat.question.skip', 'Skip')
} as const

/** Quiet ghost Skip until there is an answer, then a filled Submit/Next. */
export function NativeChatQuestionConfirmButton({
  label,
  answered,
  enterHint,
  disabled,
  onConfirm
}: {
  label: string
  answered: boolean
  /** Only where Enter confirms: it adds a line in a multiline answer and toggles a multi-select row. */
  enterHint: boolean
  disabled: boolean
  onConfirm: () => void
}): React.JSX.Element {
  return (
    <Button
      type="button"
      variant={answered ? 'default' : 'ghost-muted'}
      size="sm"
      disabled={disabled}
      onClick={onConfirm}
      // min-w fits 'Submit ↵', so the answer field keeps its width when Skip turns into Submit.
      className="min-w-23 shrink-0"
    >
      {label}
      {enterHint ? (
        <span aria-hidden className="text-2xs font-medium opacity-70">
          ↵
        </span>
      ) : null}
    </Button>
  )
}
