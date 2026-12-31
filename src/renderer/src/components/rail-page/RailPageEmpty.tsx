import React from 'react'
import { cn } from '@/lib/class-names'

/** A rail page's empty or connect state: what the page is for in one line, then the first step. */
export function RailPageEmpty({
  icon: Icon,
  title,
  description,
  children,
  className
}: {
  icon: React.ComponentType<{ className?: string }>
  title: React.ReactNode
  description?: React.ReactNode
  /** Actions, the first step leading. */
  children?: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <div
      data-rail-page-empty=""
      className={cn(
        'flex min-h-72 flex-1 flex-col items-center justify-center gap-4 px-(--rail-page-gutter) pt-8 pb-16 text-center',
        className
      )}
    >
      <Icon className="size-8 text-muted-foreground" />
      <div className="space-y-1">
        <h2 className="text-sm font-semibold">{title}</h2>
        {description ? (
          <p className="mx-auto max-w-sm text-xs leading-5 text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {React.Children.toArray(children).length > 0 ? (
        <div className="flex flex-wrap items-center justify-center gap-2">{children}</div>
      ) : null}
    </div>
  )
}
