import { useTranslate } from '@/i18n/use-translate'
import { OnboardingInlineCommandTerminal } from '../OnboardingInlineCommandTerminal'

export function GitHubSignInTerminal(): React.JSX.Element {
  const t = useTranslate()
  return (
    <OnboardingInlineCommandTerminal
      command="gh auth login"
      terminalHeightPx={240}
      terminalTopMarginPx={8}
      descriptionPaddingClassName="px-3 py-2"
      title={t('auto.components.onboarding.IntegrationsStep.6d469169f2', 'GitHub setup')}
      ariaLabel={t(
        'auto.components.onboarding.IntegrationsStep.f9d2e12d17',
        'GitHub sign in command'
      )}
      description={t(
        'landing.githubSignInSteps',
        'Press Enter, then follow the steps in your browser. This closes when you’re signed in.'
      )}
    />
  )
}
