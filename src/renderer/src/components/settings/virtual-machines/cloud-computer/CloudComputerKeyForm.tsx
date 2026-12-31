import React, { useId, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useTranslate } from '@/i18n/use-translate'
import { ephemeralVmErrorText } from '@/runtime/ephemeral-vm/ephemeral-vm-error-copy'
import {
  CLOUD_COMPUTER_PROVIDER_METADATA,
  type CloudComputerProvider
} from '../../../../../../shared/cloud-computer/cloud-computer'

async function saveProviderKey(
  provider: CloudComputerProvider,
  key: string
): Promise<string | null> {
  try {
    const result = await window.api.cloudComputer.saveKey({ provider, key })
    return result.ok ? null : ephemeralVmErrorText(result)
  } catch (caught) {
    return caught instanceof Error ? caught.message : String(caught)
  }
}

export function CloudComputerKeyForm({
  provider,
  replacing,
  onSaved,
  onCancel
}: {
  provider: CloudComputerProvider
  replacing: boolean
  onSaved: () => void
  onCancel?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const errorId = useId()
  const meta = CLOUD_COMPUTER_PROVIDER_METADATA[provider]
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async (): Promise<void> => {
    const trimmed = key.trim()
    if (busy) {
      return
    }
    if (!trimmed) {
      setError(t('forms.required', 'This field is required.'))
      return
    }
    setBusy(true)
    setError(null)
    const failure = await saveProviderKey(provider, trimmed)
    setBusy(false)
    if (failure !== null) {
      setError(failure)
      return
    }
    setKey('')
    onSaved()
  }

  return (
    <form
      className="flex flex-col gap-1.5"
      onSubmit={(event) => {
        event.preventDefault()
        void save()
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Input
          type="password"
          autoComplete="off"
          spellCheck={false}
          aria-label={meta.keyLabel}
          placeholder={meta.keyPlaceholder}
          value={key}
          aria-invalid={error !== null}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => {
            setError(null)
            setKey(event.target.value)
          }}
          className="h-8 min-w-0 flex-1 basis-48"
        />
        <Button type="submit" size="sm" disabled={busy}>
          {busy
            ? t('cloudComputer.key.checking', 'Checking…')
            : replacing
              ? t('cloudComputer.key.replace', 'Replace key')
              : t('cloudComputer.key.add', 'Add key')}
        </Button>
        {onCancel ? (
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onCancel}>
            {t('cloudComputer.key.cancel', 'Cancel')}
          </Button>
        ) : null}
      </div>
      {error ? (
        <p id={errorId} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  )
}
