import { CornerLeftUp } from 'lucide-react'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import { OnboardingOptionList, OnboardingOptionRow } from './OnboardingOptionRow'

/** One message to write, already filled in, with other starts underneath. */
export function OnboardingTaskStep({
  suggestions,
  task,
  onTaskChange
}: {
  suggestions: readonly string[]
  task: string
  onTaskChange: (task: string) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="space-y-5">
      <Textarea
        value={task}
        aria-label={t('components.onboarding.task.label', 'First task')}
        placeholder={t('components.onboarding.task.placeholder', 'Describe a task')}
        className="min-h-28 resize-none"
        onChange={(event) => onTaskChange(event.target.value)}
      />
      <div className="space-y-2">
        <h2 className="text-xs font-medium text-muted-foreground">
          {t('components.onboarding.task.ideas', 'Or start with')}
        </h2>
        <OnboardingOptionList>
          {suggestions
            .filter((suggestion) => suggestion !== task)
            .map((suggestion) => (
              <OnboardingOptionRow
                key={suggestion}
                title={<span className="font-normal">{suggestion}</span>}
                trailing={<CornerLeftUp className="size-4 shrink-0 text-muted-foreground" />}
                onClick={() => onTaskChange(suggestion)}
              />
            ))}
        </OnboardingOptionList>
      </div>
    </div>
  )
}
