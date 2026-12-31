import type { ReactNode } from 'react'
import { cn } from '@/lib/class-names'
import { LookCommentButton } from './LookCommentButton'

/** One group of tokens with its own title and comment button. */
export function LookSection({
  part,
  title,
  children
}: {
  part: string
  title: string
  children: ReactNode
}): React.JSX.Element {
  return (
    <section aria-label={title} className="flex flex-col gap-3">
      <div className="group/part flex h-6 items-center justify-between">
        <h3 className="text-sm font-medium">{title}</h3>
        <LookCommentButton part={part} label={title} />
      </div>
      {children}
    </section>
  )
}

export function LookPartCaption({
  part,
  name,
  detail,
  className,
  children
}: {
  part: string
  name: string
  detail?: string
  className?: string
  children?: ReactNode
}): React.JSX.Element {
  return (
    <div className={cn('flex h-6 min-w-0 items-center gap-1.5 text-xs', className)}>
      <span className="truncate font-medium">{name}</span>
      {detail ? <span className="truncate text-muted-foreground">{detail}</span> : null}
      <span className="ml-auto flex shrink-0 items-center">
        {children}
        <LookCommentButton part={part} label={name} />
      </span>
    </div>
  )
}
