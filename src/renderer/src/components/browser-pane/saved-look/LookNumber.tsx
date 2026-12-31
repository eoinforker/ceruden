import { useState } from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/class-names'

/** A small number that applies while you type or press the arrow keys, and settles when you leave. */
export function LookNumber({
  label,
  caption,
  value,
  min,
  max,
  step = 1,
  onChange,
  className
}: {
  label: string
  /** The label in short, for rows where the number alone would not say what it is. */
  caption?: string
  value: number
  min: number
  max: number
  step?: number
  onChange: (value: number) => void
  className?: string
}): React.JSX.Element {
  const [draft, setDraft] = useState<string | null>(null)
  const field = (
    <Input
      type="number"
      density="compact"
      aria-label={label}
      title={label}
      min={min}
      max={max}
      step={step}
      value={draft ?? String(value)}
      className={cn('w-16', className)}
      onChange={(event) => {
        setDraft(event.target.value)
        const next = event.target.valueAsNumber
        if (Number.isFinite(next) && next >= min && next <= max) {
          onChange(next)
        }
      }}
      onBlur={() => setDraft(null)}
    />
  )
  return caption ? (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      <span aria-hidden="true">{caption}</span>
      {field}
    </span>
  ) : (
    field
  )
}
