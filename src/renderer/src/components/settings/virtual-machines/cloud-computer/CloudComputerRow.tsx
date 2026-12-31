import React from 'react'
import { ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/class-names'
import { useTranslate, type Translate } from '@/i18n/use-translate'
import { getIntlLocale } from '@/i18n/i18n'
import { formatUiRelativeTime } from '@/i18n/relative-time-format'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { cloudComputerName } from '@/runtime/ephemeral-vm/cloud-computer-copy'
import { ephemeralVmErrorText } from '@/runtime/ephemeral-vm/ephemeral-vm-error-copy'
import {
  CLOUD_COMPUTER_PROVIDER_METADATA,
  DEFAULT_CLOUD_COMPUTER_PROVIDER,
  cloudComputerSpecFor,
  type CloudComputer,
  type CloudComputerState
} from '../../../../../../shared/cloud-computer/cloud-computer'

function stateLabel(state: CloudComputerState, t: Translate): string {
  switch (state) {
    case 'starting':
      return t('cloudComputer.state.starting', 'Starting')
    case 'on':
      return t('cloudComputer.state.on', 'On')
    case 'stopping':
      return t('cloudComputer.state.stopping', 'Going to sleep')
    case 'asleep':
      return t('cloudComputer.state.asleep', 'Asleep')
    case 'failed':
      return t('cloudComputer.state.failed', 'Not working')
    case 'deleting':
      return t('cloudComputer.state.deleting', 'Deleting')
    case 'gone':
      return t('cloudComputer.state.gone', 'Not on this account')
    case 'unknown':
      return t('cloudComputer.state.unknown', 'Couldn’t check')
  }
}

function facts(computer: CloudComputer, t: Translate): string[] {
  const { state, size, sleepsAt, filesKeptUntil, monthDollars } = computer
  const provider = computer.provider ?? DEFAULT_CLOUD_COMPUTER_PROVIDER
  const meta = CLOUD_COMPUTER_PROVIDER_METADATA[provider]
  const on = state === 'on'
  return [
    meta.shortLabel,
    stateLabel(state, t),
    on && size && !meta.managed
      ? t('cloudComputer.list.hourly', '${{price}} an hour', {
          price: cloudComputerSpecFor(provider, size).dollarsPerHour
        })
      : null,
    !on
      ? null
      : sleepsAt === null
        ? t('cloudComputer.list.staysOn', 'stays on until you stop it')
        : t('cloudComputer.list.sleeps', 'sleeps {{when}}', {
            when: formatUiRelativeTime(Math.max(0, sleepsAt - Date.now()))
          }),
    state === 'asleep' && filesKeptUntil !== null
      ? t('cloudComputer.list.filesKept', 'files kept until at least {{date}}', {
          date: new Date(filesKeptUntil).toLocaleDateString(getIntlLocale(), {
            month: 'short',
            day: 'numeric'
          })
        })
      : null,
    monthDollars !== null
      ? t('cloudComputer.list.month', '${{amount}} this month', { amount: monthDollars.toFixed(2) })
      : null
  ].filter((fact) => fact !== null)
}

export function CloudComputerRow({
  computer,
  busy,
  onSleep,
  onDelete,
  onForget
}: {
  computer: CloudComputer
  busy: boolean
  onSleep: () => void
  onDelete: () => void
  onForget: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { state, failure, runtimeId, machineId, workspaceId, fromElsewhere, previewUrl } = computer
  const changing = state === 'starting' || state === 'stopping' || state === 'deleting'
  const costing = state === 'on' || state === 'starting' || state === 'stopping'
  const canDelete = runtimeId !== null || machineId !== null
  const otherAccount = failure?.errorCode === 'cloudComputerOtherAccount'
  const note =
    runtimeId !== null
      ? null
      : fromElsewhere
        ? t(
            'cloudComputer.list.elsewhere',
            'Started by Ceruden on another computer that uses this account.'
          )
        : t(
            'cloudComputer.list.unused',
            'No workspace here uses it. Delete it if you don’t need it.'
          )
  return (
    <div data-settings-row="" className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
      <span
        aria-hidden
        className={cn(
          'size-2 shrink-0 rounded-full',
          failure ? 'bg-destructive' : costing ? 'bg-foreground' : 'bg-muted-foreground/40'
        )}
      />
      <div className="min-w-0 grow basis-52 space-y-1">
        <p className="truncate text-sm font-medium">{computer.name || cloudComputerName(t)}</p>
        <p className="text-xs text-muted-foreground">{facts(computer, t).join(' · ')}</p>
        {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
        {failure ? (
          <p className="text-xs text-destructive">{ephemeralVmErrorText(failure)}</p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {previewUrl && state === 'on' && !failure ? (
          <Button
            size="sm"
            variant="ghost"
            disabled={busy}
            onClick={() => openAppHttpLink(previewUrl, { destination: 'system' })}
          >
            {t('cloudComputer.list.preview', 'Preview')}
            <ExternalLink />
          </Button>
        ) : null}
        {otherAccount ? (
          <Button size="sm" variant="ghost" disabled={busy} onClick={onForget}>
            {t('cloudComputer.list.forget', 'Remove from list')}
          </Button>
        ) : null}
        {state === 'on' && !failure && (runtimeId === null || workspaceId !== null) ? (
          <Button size="sm" variant="ghost" disabled={busy} onClick={onSleep}>
            {t('cloudComputer.list.sleep', 'Sleep')}
          </Button>
        ) : null}
        <Button
          size="sm"
          variant="ghost"
          disabled={busy || changing || !canDelete}
          onClick={onDelete}
        >
          {failure
            ? t('cloudComputer.list.retryDelete', 'Try deleting again')
            : t('cloudComputer.list.delete', 'Delete')}
        </Button>
      </div>
    </div>
  )
}
