import React, { useId, useState } from 'react'
import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { DialogError } from '@/components/ui/dialog-parts'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import {
  biggerCloudPlans,
  type CerudenCloudAccountSummary,
  type CerudenCloudPlan
} from '../../../../../../shared/cloud-computer/cloud-computer'
import { changeCloudAccount, cloudPlanName } from './cloud-account-change'

const MIN_SEATS = 2
const MAX_SEATS = 50

/** Moves to a bigger plan, or changes how many seats a team has. */
export function CloudPlanDialog({
  open,
  onOpenChange,
  ...props
}: {
  account: CerudenCloudAccountSummary
  /** People on the team now, counting whoever pays. */
  seatsTaken: number
  open: boolean
  onOpenChange: (open: boolean) => void
  onChanged: () => void
}): React.JSX.Element {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Mounted per opening, so each one starts from the plan as it is now. */}
        {open ? <PlanForm {...props} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  )
}

function PlanForm({
  account,
  seatsTaken,
  onChanged,
  onDone
}: {
  account: CerudenCloudAccountSummary
  seatsTaken: number
  onChanged: () => void
  onDone: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const locale = useIntlLocale()
  const seatsId = useId()
  const isTeam = account.plan === 'team'
  const choices = isTeam
    ? account.plans.filter(({ id }) => id === 'team')
    : biggerCloudPlans(account)
  const [plan, setPlan] = useState<CerudenCloudPlan>(choices[0]?.id ?? 'team')
  const fewest = Math.max(MIN_SEATS, seatsTaken)
  const [seats, setSeats] = useState(isTeam ? account.seats : MIN_SEATS)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const money = (dollars: number): string =>
    dollars.toLocaleString(locale, {
      style: 'currency',
      currency: 'USD',
      trailingZeroDisplay: 'stripIfInteger'
    })
  const monthly = (id: CerudenCloudPlan | null, count: number): number =>
    (account.plans.find((offer) => offer.id === id)?.dollars ?? 0) * count
  const chosenSeats = plan === 'team' ? seats : 1
  const before = monthly(account.plan, account.seats)
  const after = monthly(plan, chosenSeats)
  const today = Math.max(0, after - before) * account.periodLeft
  const isSame = plan === account.plan && chosenSeats === account.seats

  const save = async (): Promise<void> => {
    setBusy(true)
    setError(null)
    const failure = await changeCloudAccount({ kind: 'plan', plan, seats: chosenSeats })
    setBusy(false)
    if (failure !== null) {
      setError(failure)
      return
    }
    onChanged()
    onDone()
  }

  return (
    <>
      <DialogHeader>
        <DialogTitle>
          {isTeam
            ? t('cloudComputer.plan.seatsTitle', 'Change seats')
            : t('cloudComputer.plan.title', 'Change plan')}
        </DialogTitle>
        <DialogDescription>
          {isTeam
            ? t(
                'cloudComputer.plan.seatsAbout',
                'Each seat lets one more person in and adds {{hours}} hours a month for everyone to share.',
                { hours: choices[0]?.hours ?? 0 }
              )
            : t(
                'cloudComputer.plan.about',
                'It starts as soon as you pay, with your computers and files as they are.'
              )}
        </DialogDescription>
      </DialogHeader>
      {isTeam ? null : (
        <RadioGroup
          value={plan}
          aria-label={t('cloudComputer.plan.title', 'Change plan')}
          onValueChange={(value) =>
            setPlan(choices.find(({ id }) => id === value)?.id ?? choices[0].id)
          }
        >
          {choices.map((offer) => (
            <RadioGroupItem key={offer.id} value={offer.id} variant="card">
              <span className="flex items-baseline justify-between gap-3 text-sm font-medium">
                {cloudPlanName(t, offer.id)}
                <span>
                  {offer.id === 'team'
                    ? t('cloudComputer.plan.perPerson', '{{price}} a person, a month', {
                        price: money(offer.dollars)
                      })
                    : t('cloudComputer.plan.perMonth', '{{price}} a month', {
                        price: money(offer.dollars)
                      })}
                </span>
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {offer.id === 'team'
                  ? t(
                      'cloudComputer.plan.teamPoints',
                      '{{hours}} hours a person in one shared pool, and {{maxOn}} computers on at once each',
                      { hours: offer.hours, maxOn: offer.maxOn }
                    )
                  : t(
                      'cloudComputer.plan.points',
                      '{{hours}} hours a month, and {{maxOn}} computers on at once',
                      { hours: offer.hours, maxOn: offer.maxOn }
                    )}
              </span>
            </RadioGroupItem>
          ))}
        </RadioGroup>
      )}
      {plan === 'team' ? (
        <div className="flex items-center justify-between gap-4">
          <span id={seatsId} className="text-sm font-medium">
            {t('cloudComputer.plan.seats', 'Seats, counting you')}
          </span>
          <div role="group" aria-labelledby={seatsId} className="flex items-center gap-1">
            <Button
              size="icon-sm"
              variant="outline"
              aria-label={t('cloudComputer.plan.fewer', 'One seat fewer')}
              disabled={busy || seats <= fewest}
              onClick={() => setSeats(seats - 1)}
            >
              <Minus />
            </Button>
            <output className="w-10 text-center text-sm tabular-nums">{seats}</output>
            <Button
              size="icon-sm"
              variant="outline"
              aria-label={t('cloudComputer.plan.more', 'One more seat')}
              disabled={busy || seats >= MAX_SEATS}
              onClick={() => setSeats(seats + 1)}
            >
              <Plus />
            </Button>
          </div>
        </div>
      ) : null}
      <p className="text-sm text-muted-foreground">
        {isSame
          ? t('cloudComputer.plan.same', 'You pay {{monthly}} a month now.', {
              monthly: money(after)
            })
          : today > 0
            ? t(
                'cloudComputer.plan.costsMore',
                'About {{today}} now for the rest of this month and its share of the hours, then {{monthly}} a month.',
                { today: money(today), monthly: money(after) }
              )
            : t(
                'cloudComputer.plan.costsLess',
                'Nothing to pay now, and {{monthly}} a month from your next payment. You keep this month’s hours.',
                { monthly: money(after) }
              )}
      </p>
      {error ? <DialogError>{error}</DialogError> : null}
      <DialogFooter>
        <Button variant="ghost" disabled={busy} onClick={onDone}>
          {t('cloudComputer.key.cancel', 'Cancel')}
        </Button>
        <Button disabled={busy || isSame} onClick={() => void save()}>
          {today > 0
            ? t('cloudComputer.plan.pay', 'Pay and change')
            : t('cloudComputer.plan.change', 'Change')}
        </Button>
      </DialogFooter>
    </>
  )
}
