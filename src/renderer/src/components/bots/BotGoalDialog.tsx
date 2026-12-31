// New goal: what must be true, how often the bot checks, and when it gives up. The first check starts at once.
import { useId, useState } from 'react'
import { Target } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../shared/bot-types'
import {
  GOAL_DEFAULT_CHECKS,
  GOAL_TEXT_MAX_LENGTH,
  agentSpendIsMeasured
} from '../../../../shared/automations/automation-goal'
import { goalMoney, GOAL_SPEND_LIMITS, startBotGoal } from './bot-goal'
import { botErrorMessage } from './bot-presentation'

const CHECK_LIMITS = [5, 10, GOAL_DEFAULT_CHECKS, 50]

/** Always in view while the bot has no goal under way. */
export function BotGoalButton({
  bot,
  onClick
}: {
  bot: Bot
  onClick: () => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <button
      type="button"
      className="flex min-h-7 w-full items-center gap-2 rounded-sm px-2 text-left text-[13px] text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
      onClick={onClick}
    >
      <span className="flex w-4 shrink-0 justify-center">
        <Target className="size-3.5" />
      </span>
      <span className="min-w-0 truncate">
        {t('bots.goals.title', 'Give {{name}} a goal', { name: bot.name })}
      </span>
    </button>
  )
}

export function BotGoalDialog({
  bot,
  open,
  onOpenChange
}: {
  bot: Bot
  open: boolean
  onOpenChange: (open: boolean) => void
}): React.JSX.Element {
  const t = useTranslate()
  const id = useId()
  const [outcome, setOutcome] = useState('')
  const [pace, setPace] = useState('0 * * * *')
  const [checks, setChecks] = useState(GOAL_DEFAULT_CHECKS)
  const [spend, setSpend] = useState(0)
  const canLimitSpend = agentSpendIsMeasured(bot.agent)
  const [starting, setStarting] = useState(false)
  const paces = [
    { value: '*/30 * * * *', label: t('bots.goals.everyHalfHour', 'Every 30 minutes') },
    { value: '0 * * * *', label: t('bots.goals.everyHour', 'Every hour') },
    { value: '0 */4 * * *', label: t('bots.goals.everyFourHours', 'Every 4 hours') },
    { value: '0 9 * * *', label: t('bots.goals.everyDay', 'Every day at 9:00') }
  ]
  const start = async (): Promise<void> => {
    if (starting || !outcome.trim()) {
      return
    }
    setStarting(true)
    try {
      await startBotGoal(bot, {
        outcome: outcome.trim(),
        schedule: pace,
        maxChecks: checks,
        ...(canLimitSpend && spend > 0 ? { maxSpendUsd: spend } : {})
      })
      setOutcome('')
      onOpenChange(false)
      toast.success(
        t('bots.goals.started', '{{name}} is on it. The first check has started.', {
          name: bot.name
        })
      )
    } catch (error) {
      toast.error(botErrorMessage(error))
    }
    setStarting(false)
  }
  return (
    <Dialog open={open} onOpenChange={(next) => !starting && onOpenChange(next)}>
      <DialogContent size="compact" scrollable>
        <DialogHeader>
          <DialogTitle>
            {t('bots.goals.title', 'Give {{name}} a goal', { name: bot.name })}
          </DialogTitle>
          <DialogDescription>
            {t(
              'bots.goals.description',
              'It keeps working until this is true, then stops and shows you the proof.'
            )}
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid min-w-0 gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void start()
          }}
        >
          <div className="grid gap-1.5">
            <Label variant="dialog-field" htmlFor={`${id}-outcome`}>
              {t('bots.goals.outcome', 'What should be true when it’s done?')}
            </Label>
            <Textarea
              id={`${id}-outcome`}
              autoFocus
              rows={3}
              value={outcome}
              maxLength={GOAL_TEXT_MAX_LENGTH}
              placeholder={t(
                'bots.goals.placeholder',
                'Every check on main passes, three runs in a row'
              )}
              onChange={(event) => setOutcome(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault()
                  void start()
                }
              }}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="grid min-w-0 gap-1.5">
              <Label variant="dialog-field" htmlFor={`${id}-pace`}>
                {t('bots.goals.pace', 'Check on it')}
              </Label>
              <Select value={pace} onValueChange={setPace}>
                <SelectTrigger id={`${id}-pace`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {paces.map(({ value, label }) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid min-w-0 gap-1.5">
              <Label variant="dialog-field" htmlFor={`${id}-checks`}>
                {t('bots.goals.limit', 'Give up after')}
              </Label>
              <Select value={String(checks)} onValueChange={(value) => setChecks(Number(value))}>
                <SelectTrigger id={`${id}-checks`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CHECK_LIMITS.map((limit) => (
                    <SelectItem key={limit} value={String(limit)}>
                      {t('bots.goals.checks', '{{count}} checks', { count: limit })}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {canLimitSpend ? (
            <div className="grid min-w-0 gap-1.5">
              <Label variant="dialog-field" htmlFor={`${id}-spend`}>
                {t('bots.goals.spendLimit', 'Spending limit')}
              </Label>
              <Select value={String(spend)} onValueChange={(value) => setSpend(Number(value))}>
                <SelectTrigger id={`${id}-spend`} className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="0">{t('bots.goals.noSpendLimit', 'No limit')}</SelectItem>
                  {GOAL_SPEND_LIMITS.map((limit) => (
                    <SelectItem key={limit} value={String(limit)}>
                      {goalMoney(limit)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {spend > 0 ? (
                <p className="text-xs text-muted-foreground">
                  {t(
                    'bots.goals.spendNote',
                    'Counted at API prices while it works, so it can go a little over. On a subscription it’s an estimate, not a charge.'
                  )}
                </p>
              ) : null}
            </div>
          ) : null}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={starting}
              onClick={() => onOpenChange(false)}
            >
              {t('bots.goals.cancel', 'Cancel')}
            </Button>
            <Button type="submit" disabled={starting || !outcome.trim()}>
              {t('bots.goals.start', 'Start')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
