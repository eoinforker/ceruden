import type { Translate } from '@/i18n/use-translate'
import type { StepId } from './use-onboarding-flow-types'

export function onboardingStepCopy(
  t: Translate,
  step: StepId,
  hasBots: boolean
): { title: string; subtitle: string; label: string } {
  switch (step) {
    case 'project':
      return {
        title: t('components.onboarding.project.title', 'What are you working on?'),
        subtitle: t(
          'components.onboarding.project.subtitle',
          'Your agents work in this folder. You see every change before it ships.'
        ),
        label: t('components.onboarding.project.label', 'Your project')
      }
    case 'tools':
      return {
        title: t('components.onboarding.tools.title', 'What do you already use?'),
        subtitle: t(
          'components.onboarding.tools.subtitle',
          'Sign in once and every agent on this computer can work with it.'
        ),
        label: t('components.onboarding.tools.label', 'Your tools')
      }
    case 'helper':
      return {
        title: t('components.onboarding.helper.title', 'Who should help first?'),
        subtitle: hasBots
          ? t(
              'components.onboarding.helper.subtitle',
              'A bot has one job and remembers your project. You can add more later.'
            )
          : t(
              'components.onboarding.helper.subtitleAgent',
              'It does the work and shows you what it changed.'
            ),
        label: t('components.onboarding.helper.label', 'Your first helper')
      }
    case 'task':
      return {
        title: t('components.onboarding.task.title', 'What should it do first?'),
        subtitle: t(
          'components.onboarding.task.subtitleSend',
          'Send this one or write your own. It gets going when you press Start.'
        ),
        label: t('components.onboarding.task.label', 'First task')
      }
  }
}
