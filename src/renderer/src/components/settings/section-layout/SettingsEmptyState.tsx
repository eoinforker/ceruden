import type React from 'react'

/** The one look for a list with nothing in it yet: what it is for, and its first step at the end. */
export function SettingsEmptyState({
  children,
  action,
  note
}: {
  children: React.ReactNode
  action?: React.ReactNode
  note?: React.ReactNode
}): React.JSX.Element {
  return (
    <div className="space-y-2 rounded-xl border border-dashed border-border px-5 py-3">
      <div className="flex min-h-7 flex-wrap items-center gap-x-4 gap-y-3">
        <p className="min-w-0 flex-1 basis-52 text-sm text-muted-foreground">{children}</p>
        {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
      </div>
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
    </div>
  )
}
