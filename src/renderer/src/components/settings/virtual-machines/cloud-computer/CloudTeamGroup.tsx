import React, { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { useConfirmationDialog } from '@/components/dismiss/confirmation/confirmation-dialog-context'
import { useMountedRef } from '@/hooks/useMountedRef'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type {
  CerudenCloudAccountSummary,
  CerudenCloudTeam
} from '../../../../../../shared/cloud-computer/cloud-computer'
import { SettingsGroup } from '../../section-layout/SettingsGroup'
import { changeCloudAccount } from './cloud-account-change'
import { CloudPlanDialog } from './CloudPlanDialog'
import { CloudTeamInvite } from './CloudTeamInvite'

/** The people on a team, shown to whoever pays for it. */
export function CloudTeamGroup({
  account,
  onChanged
}: {
  account: CerudenCloudAccountSummary
  onChanged: () => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  const confirm = useConfirmationDialog()
  const mountedRef = useMountedRef()
  const [team, setTeam] = useState<CerudenCloudTeam | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const [changingSeats, setChangingSeats] = useState(false)

  const refresh = useCallback(async (): Promise<void> => {
    const next = await window.api.cloudComputer.team().catch(() => null)
    if (next && mountedRef.current) {
      setTeam(next)
    }
  }, [mountedRef])
  useEffect(() => {
    void refresh()
  }, [refresh])

  if (!team) {
    return null
  }
  const taken = team.people.length + 1
  const remove = async (person: CerudenCloudTeam['people'][number]): Promise<void> => {
    const confirmed = await confirm({
      title: t('cloudComputer.team.removeTitle', 'Remove @{{handle}} from your team?', {
        handle: person.handle
      }),
      description: t(
        'cloudComputer.team.removeAbout',
        'Their cloud computers go to sleep within a few minutes and are kept for 30 days. You can give the seat to someone else.'
      ),
      confirmLabel: t('cloudComputer.key.remove', 'Remove'),
      confirmVariant: 'destructive'
    })
    if (!confirmed) {
      return
    }
    setRemoving(person.githubId)
    const failure = await changeCloudAccount({ kind: 'removePerson', githubId: person.githubId })
    setRemoving(null)
    if (failure !== null) {
      toast.error(failure)
    }
    await refresh()
  }
  const hours = (value: number): string =>
    value.toLocaleString(locale, { maximumFractionDigits: 1 })

  return (
    <SettingsGroup
      title={t('cloudComputer.team.title', 'Your team')}
      description={t(
        'cloudComputer.team.about',
        '{{taken}} of {{seats}} seats taken. Everyone uses the same hours, on computers only they can open.',
        { taken, seats: team.seats }
      )}
      action={
        <Button size="sm" variant="outline" onClick={() => setChangingSeats(true)}>
          {t('cloudComputer.plan.seatsTitle', 'Change seats')}
        </Button>
      }
    >
      <PersonRow
        handle={account.handle}
        note={t('cloudComputer.team.owner', 'You, and you pay for the team')}
      />
      {team.people.map((person) => (
        <PersonRow
          key={person.githubId}
          handle={person.handle}
          note={
            person.hasJoined
              ? t('cloudComputer.team.used', '{{hours}} hours used this month', {
                  hours: hours(person.usedHours)
                })
              : t(
                  'cloudComputer.team.waiting',
                  'Hasn’t signed in yet. In Ceruden, they choose Cloud computer and sign in with GitHub.'
                )
          }
          action={
            <Button
              size="sm"
              variant="ghost"
              disabled={removing !== null}
              onClick={() => void remove(person)}
            >
              {t('cloudComputer.key.remove', 'Remove')}
            </Button>
          }
        />
      ))}
      {taken < team.seats ? (
        <CloudTeamInvite onAdded={() => void refresh()} />
      ) : (
        <p data-settings-row="" className="py-4 text-xs text-muted-foreground">
          {t(
            'cloudComputer.team.full',
            'Every seat is taken. To let someone else in, change your seats.'
          )}
        </p>
      )}
      <CloudPlanDialog
        account={account}
        seatsTaken={taken}
        open={changingSeats}
        onOpenChange={setChangingSeats}
        onChanged={() => {
          onChanged()
          void refresh()
        }}
      />
    </SettingsGroup>
  )
}

function PersonRow({
  handle,
  note,
  action
}: {
  handle: string
  note: string
  action?: React.ReactNode
}): React.JSX.Element {
  return (
    <div data-settings-row="" className="flex items-center gap-4 py-3">
      <div className="min-w-0 grow space-y-1">
        <p className="truncate text-sm font-medium">@{handle}</p>
        <p className="text-xs text-muted-foreground">{note}</p>
      </div>
      {action}
    </div>
  )
}
