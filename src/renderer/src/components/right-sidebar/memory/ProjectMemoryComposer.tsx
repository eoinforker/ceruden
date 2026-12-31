import { useId } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { PROJECT_MEMORY_LIMITS } from '../../../../../shared/project-memory/project-memory'

export type ProjectMemoryDraft = { topic: string; text: string; replaces?: string }
export const EMPTY_MEMORY_DRAFT: ProjectMemoryDraft = { topic: '', text: '' }

export function ProjectMemoryComposer({
  draft,
  saving,
  onChange,
  onSave
}: {
  draft: ProjectMemoryDraft
  saving: boolean
  onChange: (draft: ProjectMemoryDraft) => void
  onSave: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const hint = useId()
  const changing = draft.replaces !== undefined
  const open = changing || draft.text !== '' || draft.topic !== ''
  return (
    <form
      className="grid gap-2 px-3 pt-3"
      onSubmit={(event) => {
        event.preventDefault()
        onSave()
      }}
    >
      <Textarea
        value={draft.text}
        rows={2}
        maxLength={PROJECT_MEMORY_LIMITS.text}
        aria-label={t('projectMemory.text', 'What agents should know')}
        aria-describedby={open ? hint : undefined}
        placeholder={t('projectMemory.placeholder', 'Tell every agent on this project…')}
        className="min-h-14 resize-none"
        onChange={(event) => onChange({ ...draft, text: event.target.value })}
      />
      {open ? (
        <>
          <div className="flex items-center gap-2">
            <Input
              value={draft.topic}
              disabled={changing}
              maxLength={PROJECT_MEMORY_LIMITS.topic}
              aria-label={t('projectMemory.topic', 'Topic')}
              placeholder={t('projectMemory.topicPlaceholder', 'Topic, like API errors')}
              density="compact"
              className="min-w-0 flex-1"
              onChange={(event) => onChange({ ...draft, topic: event.target.value })}
            />
            <Button
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => onChange(EMPTY_MEMORY_DRAFT)}
            >
              {t('projectMemory.cancel', 'Cancel')}
            </Button>
            <Button type="submit" size="xs" disabled={saving || draft.text.trim() === ''}>
              {t('projectMemory.save', 'Save')}
            </Button>
          </div>
          <p id={hint} className="text-[11px] text-muted-foreground">
            {t(
              'projectMemory.topicHint',
              'With a topic it is a decision agents keep to. Without one it is a note.'
            )}
          </p>
        </>
      ) : null}
    </form>
  )
}
