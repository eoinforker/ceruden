import React, { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { toast } from 'sonner'
import { useConfirmationDialog } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import { Button } from '@/components/ui/button'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import {
  biggerCloudPlans,
  type CerudenCloudAccountSummary,
  type CloudComputerUrlResult
} from '../../../../../../shared/cloud-computer/cloud-computer'
import { SettingsRow } from '../../form-controls/SettingsFormControls'
import { changeCloudAccount } from './cloud-account-change'
import { CloudPlanDialog } from './CloudPlanDialog'

async function openManagedBillingLink(
  request: () => Promise<CloudComputerUrlResult>,
  setBusy: (value: string | null) => void,
  busyKey: string
): Promise<void> {
  setBusy(busyKey)
  try {
    const result = await request()
    if (!result.ok) {
      toast.error(result.error)
      return
    }
    openAppHttpLink(result.url, { destination: 'system' })
  } catch (error) {
    toast.error(error instanceof Error ? error.message : String(error))
  } finally {
    setBusy(null)
  }
}

/** Who is signed in to Ceruden Cloud, the hours left this month, and the way to pay. */
export function CloudComputerManagedAccountRow({
  account,
  keyHint,
  onSignOut,
  onChanged
}: {
  account: CerudenCloudAccountSummary | null | undefined
  keyHint: string | null
  onSignOut: () => void
  onChanged: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const confirm = useConfirmationDialog()
  const [busy, setBusy] = useState<string | null>(null)
  const [changingPlan, setChangingPlan] = useState(false)

  const openPlans = (): void => {
    void openManagedBillingLink(() => window.api.cloudComputer.startSignIn(), setBusy, 'plans')
  }

  const openPortal = (): void => {
    void openManagedBillingLink(
      () => window.api.cloudComputer.createBillingPortal(),
      setBusy,
      'portal'
    )
  }

  const buyHours = (): void => {
    void openManagedBillingLink(() => window.api.cloudComputer.buyExtraHours(), setBusy, 'hours')
  }

  const leaveTeam = async (): Promise<void> => {
    const confirmed = await confirm({
      title: t('cloudComputer.team.leaveTitle', 'Leave @{{owner}}’s team?', {
        owner: account?.teamOf ?? ''
      }),
      description: t(
        'cloudComputer.team.leaveAbout',
        'Your cloud computers go to sleep within a few minutes and are kept for 30 days. To use them after that, you’ll need your own plan.'
      ),
      confirmLabel: t('cloudComputer.team.leave', 'Leave team'),
      confirmVariant: 'destructive'
    })
    if (!confirmed) {
      return
    }
    setBusy('leave')
    const failure = await changeCloudAccount({ kind: 'leaveTeam' })
    setBusy(null)
    if (failure !== null) {
      toast.error(failure)
    }
    onChanged()
  }

  const totalHours = account ? account.includedHours + account.extraHours : 0
  const hours = (value: number): string =>
    value.toLocaleString(locale, { maximumFractionDigits: 1 })
  const hasRenewalDate = typeof account?.renewsAt === 'number' && account.renewsAt > 0
  const description = !account
    ? t(
        'cloudComputer.managed.sessionFallback',
        'Signed in to Ceruden Cloud (session ending in {{hint}}).',
        { hint: keyHint ?? '' }
      )
    : account.plan
      ? hasRenewalDate
        ? t(
            'cloudComputer.managed.workingHours',
            'Signed in as @{{handle}}. {{left}} of {{included}} working hours left until {{date}}, with {{on}} of {{maxOn}} computers on.',
            {
              handle: account.handle,
              left: hours(Math.max(0, totalHours - account.usedHours)),
              included: hours(totalHours),
              date: new Date(account.renewsAt!).toLocaleDateString(locale, {
                day: 'numeric',
                month: 'short'
              }),
              on: account.on,
              maxOn: account.maxOn
            }
          )
        : t(
            'cloudComputer.managed.workingHoursNoDate',
            'Signed in as @{{handle}}. {{left}} of {{included}} working hours left this period, with {{on}} of {{maxOn}} computers on.',
            {
              handle: account.handle,
              left: hours(Math.max(0, totalHours - account.usedHours)),
              included: hours(totalHours),
              on: account.on,
              maxOn: account.maxOn
            }
          )
      : account.canSubscribe
        ? t(
            'cloudComputer.managed.pickPlan',
            'Signed in as @{{handle}}. Pick a plan to start a computer.',
            { handle: account.handle }
          )
        : t(
            'cloudComputer.managed.notOpenYet',
            'Signed in as @{{handle}}. Ceruden Cloud isn’t open to this account yet.',
            { handle: account.handle }
          )

  return (
    <SettingsRow
      alignTop
      label={t('cloudComputer.managed.accountLabel', 'Ceruden Cloud account')}
      description={
        account?.teamOf
          ? `${description} ${t('cloudComputer.team.sharedHours', 'You’re on @{{owner}}’s team, and share its hours.', { owner: account.teamOf })}`
          : description
      }
      control={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {account?.canBuyHours && (
            <Button size="sm" variant="outline" disabled={busy !== null} onClick={buyHours}>
              {t('cloudComputer.managed.buyHours', 'Add 100 hours for $10')}
              <ExternalLink />
            </Button>
          )}
          {account && biggerCloudPlans(account).length > 0 && (
            <Button
              size="sm"
              variant="outline"
              disabled={busy !== null}
              onClick={() => setChangingPlan(true)}
            >
              {t('cloudComputer.plan.title', 'Change plan')}
            </Button>
          )}
          {account?.teamOf ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy !== null}
              onClick={() => void leaveTeam()}
            >
              {t('cloudComputer.team.leave', 'Leave team')}
            </Button>
          ) : account?.plan ? (
            <Button size="sm" variant="outline" disabled={busy !== null} onClick={openPortal}>
              {t('cloudComputer.managed.manageBilling', 'Manage billing')}
              <ExternalLink />
            </Button>
          ) : account?.canSubscribe ? (
            <Button size="sm" disabled={busy !== null} onClick={openPlans}>
              {t('cloudComputer.managed.choosePlan', 'Pick a plan')}
              <ExternalLink />
            </Button>
          ) : null}
          <Button size="sm" variant="ghost" disabled={busy !== null} onClick={onSignOut}>
            {t('cloudComputer.managed.signOut', 'Sign out')}
          </Button>
          {account ? (
            <CloudPlanDialog
              account={account}
              seatsTaken={1}
              open={changingPlan}
              onOpenChange={setChangingPlan}
              onChanged={onChanged}
            />
          ) : null}
        </div>
      }
    />
  )
}
