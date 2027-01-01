import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import { onboardingStepCopy } from './onboarding-step-copy'
import { STEPS } from './use-onboarding-flow-types'

/** The setup progress bars; a finished one goes back to its step. */
export function OnboardingStepper({
  steps = STEPS,
  stepIndex,
  disabled,
  onJump
}: {
  steps?: typeof STEPS
  stepIndex: number
  disabled: boolean
  onJump: (stepIndex: number) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <div className="flex items-center gap-2">
      {steps.map((step, index) => (
        <button
          key={step.id}
          type="button"
          disabled={disabled || index > stepIndex}
          aria-label={t(
            'auto.components.onboarding.OnboardingFlow.adaa0aa627',
            'Go to onboarding step {{value0}}: {{value1}}',
            { value0: index + 1, value1: onboardingStepCopy(t, step.id, true).label }
          )}
          aria-current={index === stepIndex ? 'step' : undefined}
          className={cn(
            // Expand the invisible hit area while keeping the stepper bars 4px tall.
            'relative h-1 rounded-full bg-foreground outline-none transition-all duration-300 before:absolute before:-inset-x-1 before:-inset-y-2 focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none',
            index === stepIndex ? 'w-10' : 'w-6',
            index < stepIndex ? 'opacity-50 hover:opacity-100' : index > stepIndex && 'opacity-15'
          )}
          onClick={() => onJump(index)}
        />
      ))}
    </div>
  )
}
