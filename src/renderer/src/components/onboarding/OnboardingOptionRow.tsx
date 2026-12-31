import { RadioGroupItemSlot } from '@/components/ui/radio-group'
import { cn } from '@/lib/class-names'

type OptionRowProps = Omit<React.ComponentProps<'button'>, 'title'> & {
  picture?: React.ReactNode
  title: React.ReactNode
  detail?: React.ReactNode
  trailing?: React.ReactNode
}

/** Setup rows sharing one outline. */
export function OnboardingOptionList({ children }: { children: React.ReactNode }) {
  return (
    <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
      {children}
    </div>
  )
}

/** One row in a setup list: a picture, what it is, and a line about it. */
export function OnboardingOptionRow({
  picture,
  title,
  detail,
  trailing,
  className,
  ...props
}: OptionRowProps): React.JSX.Element {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        'flex w-full min-w-0 items-center gap-3 px-3.5 py-3 text-left transition-colors outline-none hover:bg-accent/60 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:opacity-60 data-[state=checked]:bg-accent',
        className
      )}
    >
      {picture}
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-medium text-card-foreground">{title}</span>
        {detail ? <span className="block text-xs text-muted-foreground">{detail}</span> : null}
      </span>
      {trailing}
    </button>
  )
}

/** The same row as one choice in a RadioGroup. */
export function OnboardingOptionRadio({
  value,
  ...props
}: Omit<OptionRowProps, 'value'> & { value: string }): React.JSX.Element {
  return (
    <RadioGroupItemSlot value={value}>
      <OnboardingOptionRow {...props} />
    </RadioGroupItemSlot>
  )
}

export function OnboardingOptionIcon({ children }: { children: React.ReactNode }) {
  return (
    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted text-foreground [&_svg]:size-4">
      {children}
    </span>
  )
}
