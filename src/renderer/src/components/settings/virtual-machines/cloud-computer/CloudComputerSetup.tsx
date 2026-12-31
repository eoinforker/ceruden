import React, { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import {
  CLOUD_COMPUTER_PROVIDER_METADATA,
  type CloudComputerProvider
} from '../../../../../../shared/cloud-computer/cloud-computer'
import { CloudComputerKeyForm } from './CloudComputerKeyForm'

async function launchManagedSignIn(setStarting: (value: boolean) => void): Promise<void> {
  setStarting(true)
  try {
    const result = await window.api.cloudComputer.startSignIn()
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    openAppHttpLink(result.url, { destination: 'system' })
  } catch (error) {
    toast.error(error instanceof Error ? error.message : String(error))
  } finally {
    setStarting(false)
  }
}

function Step({
  number,
  title,
  children
}: {
  number: number
  title: string
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <li className="flex gap-3">
      <span
        aria-hidden
        className="grid size-5 shrink-0 place-items-center rounded-full border border-border text-2xs font-medium tabular-nums text-muted-foreground"
      >
        {number}
      </span>
      <div className="min-w-0 flex-1 space-y-2">
        <p className="text-sm font-medium">{title}</p>
        {children}
      </div>
    </li>
  )
}

/** Shown until connected for the selected provider: 1-click sign-in for Ceruden Cloud, or API key steps for BYO providers. */
export function CloudComputerSetup({
  provider,
  onSaved
}: {
  provider: CloudComputerProvider
  onSaved: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [showManualToken, setShowManualToken] = useState(false)
  const [startingSignIn, setStartingSignIn] = useState(false)
  const meta = CLOUD_COMPUTER_PROVIDER_METADATA[provider]

  if (meta.managed) {
    return (
      <div data-settings-row="" className="space-y-4 py-4">
        <p className="text-xs text-muted-foreground">{meta.costSummary}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={startingSignIn}
            onClick={() => void launchManagedSignIn(setStartingSignIn)}
          >
            {startingSignIn
              ? t('cloudComputer.managed.openingBrowser', 'Opening browser…')
              : t('cloudComputer.managed.signInButton', 'Sign in with GitHub')}
            <ExternalLink />
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setShowManualToken((open) => !open)}
          >
            {showManualToken
              ? t('cloudComputer.managed.hideManualToken', 'Hide token input')
              : t('cloudComputer.managed.pasteTokenOption', 'Use a token instead')}
          </Button>
        </div>
        {showManualToken ? (
          <div className="space-y-2 pt-1">
            <CloudComputerKeyForm provider={provider} replacing={false} onSaved={onSaved} />
            <p className="text-xs text-muted-foreground">{meta.pasteDescription}</p>
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <div data-settings-row="" className="space-y-4 py-4">
      <p className="text-xs text-muted-foreground">{meta.costSummary}</p>
      <ol className="space-y-4">
        <Step number={1} title={meta.setupTitle}>
          <p className="text-xs text-muted-foreground">{meta.setupDescription}</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => openAppHttpLink(meta.dashboardUrl, { destination: 'system' })}
          >
            {meta.dashboardButtonLabel}
            <ExternalLink />
          </Button>
        </Step>
        <Step number={2} title={t('cloudComputer.setup.pasteTitle', 'Paste it here')}>
          <CloudComputerKeyForm provider={provider} replacing={false} onSaved={onSaved} />
          <p className="text-xs text-muted-foreground">{meta.pasteDescription}</p>
        </Step>
      </ol>
    </div>
  )
}
