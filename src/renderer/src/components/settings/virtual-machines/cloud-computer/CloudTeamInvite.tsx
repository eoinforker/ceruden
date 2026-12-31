import React, { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { changeCloudAccount } from './cloud-account-change'

/** Gives a free seat to someone by their GitHub username. */
export function CloudTeamInvite({ onAdded }: { onAdded: () => void }): React.JSX.Element {
  const t = useTranslate()
  const errorId = useId()
  const [handle, setHandle] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const label = t('cloudComputer.team.username', 'GitHub username')

  const add = async (): Promise<void> => {
    if (busy) {
      return
    }
    if (!handle.trim()) {
      setError(t('forms.required', 'This field is required.'))
      return
    }
    setBusy(true)
    setError(null)
    const failure = await changeCloudAccount({ kind: 'addPerson', handle: handle.trim() })
    setBusy(false)
    if (failure !== null) {
      setError(failure)
      return
    }
    setHandle('')
    onAdded()
  }

  return (
    <form
      data-settings-row=""
      className="flex flex-col gap-1.5 py-3"
      onSubmit={(event) => {
        event.preventDefault()
        void add()
      }}
    >
      <div className="flex items-center gap-2">
        <Input
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-label={label}
          placeholder={label}
          value={handle}
          maxLength={60}
          aria-invalid={error !== null}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => {
            setError(null)
            setHandle(event.target.value)
          }}
          className="h-8 min-w-0 flex-1"
        />
        <Button type="submit" size="sm" disabled={busy}>
          {busy
            ? t('cloudComputer.team.adding', 'Adding…')
            : t('cloudComputer.team.add', 'Add to team')}
        </Button>
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  )
}
