import { ChevronLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { getScreenSubmitModifierLabel } from '@/lib/keyboard/screen-submit-shortcut'

export function OnboardingFooter({
  busy,
  primary,
  onBack,
  onSetUpLater
}: {
  busy: boolean
  /** Absent on a step whose rows act at once. */
  primary: { label: string; disabled: boolean; onClick: () => void } | null
  onBack: (() => void) | null
  onSetUpLater: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <footer className="flex w-full shrink-0 items-center gap-2">
      {onBack ? (
        <Button variant="ghost" disabled={busy} onClick={onBack}>
          <ChevronLeft />
          {t('auto.components.onboarding.OnboardingFooter.ba58547306', 'Back')}
        </Button>
      ) : null}
      <span className="flex-1" />
      <Button variant="ghost" disabled={busy} onClick={onSetUpLater}>
        {t('auto.components.onboarding.OnboardingFooter.111d3f8d92', 'Set up later')}
      </Button>
      {primary ? (
        <Button
          aria-busy={busy}
          disabled={busy || primary.disabled}
          title={`${getScreenSubmitModifierLabel()} ↵`}
          onClick={primary.onClick}
        >
          {busy ? <LoadingSpinner className="size-4" /> : null}
          {primary.label}
        </Button>
      ) : null}
    </footer>
  )
}
