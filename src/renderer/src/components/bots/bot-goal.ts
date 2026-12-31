// A bot's goal from the app: made with its first check started, or given more checks.
import { callBotRpc } from '@/lib/bot-hosts'
import { getIntlLocale, translate } from '@/i18n/i18n'
import type { Translate } from '@/i18n/use-translate'
import type { Bot } from '../../../../shared/bot-types'
import type { Automation } from '../../../../shared/automations/automation-definition'
import {
  GOAL_DEFAULT_CHECKS,
  GOAL_MAX_CHECKS,
  GOAL_MAX_SPEND_USD
} from '../../../../shared/automations/automation-goal'
import { formatApiSpendUsd } from '../../../../shared/agent-usage/display/api-spend-format'
import type { BotAutomationRow } from '../../../../shared/bots/bot-automation-rows'
import type { BotRowFact, BotRowState } from './BotPanelRow'

const NAME_LENGTH = 60

function goalName(outcome: string): string {
  const [line = outcome] = outcome.split('\n')
  return line.length > NAME_LENGTH ? `${line.slice(0, NAME_LENGTH - 1).trimEnd()}…` : line
}

export async function startBotGoal(
  bot: Bot,
  {
    schedule,
    ...goal
  }: { outcome: string; schedule: string; maxChecks: number; maxSpendUsd?: number }
): Promise<void> {
  const { outcome } = goal
  const { automation } = await callBotRpc<{ automation: Automation }>(bot, 'automation.create', {
    name: goalName(outcome),
    prompt: outcome,
    agentId: bot.agent,
    bot: { botId: bot.id, runsIn: 'new', resultsTo: 'chat' },
    workspaceMode: 'existing',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    rrule: schedule,
    dtstart: Date.now(),
    goal
  })
  if (!automation.goal) {
    // An older host drops the goal, which would leave a schedule with no end.
    await callBotRpc(bot, 'automation.delete', { id: automation.id })
    throw new Error(
      translate(
        'bots.goals.hostTooOld',
        'This computer’s Ceruden is too old for goals. Update it first.'
      )
    )
  }
  await callBotRpc(bot, 'automation.runNow', { id: automation.id })
}

export function moreGoalChecks(goal: NonNullable<BotAutomationRow['goal']>): number {
  return Math.min(GOAL_MAX_CHECKS, goal.max + GOAL_DEFAULT_CHECKS)
}

export const GOAL_SPEND_LIMITS = [1, 5, 10, 25, 50, 100]

/** The next limit up, for a goal that used up its own. */
export function moreGoalSpend({ usd, max }: NonNullable<GoalSpend>): number {
  const past = Math.ceil(Math.max(usd, max))
  return Math.min(GOAL_MAX_SPEND_USD, GOAL_SPEND_LIMITS.find((limit) => limit > past) ?? past * 2)
}

export function goalMoney(usd: number): string {
  return formatApiSpendUsd(usd, getIntlLocale())
}

type GoalSpend = NonNullable<BotAutomationRow['goal']>['spend']

function spentLabel(goal: NonNullable<BotAutomationRow['goal']>, t: Translate): string {
  const { spend } = goal
  if (spend && spend.usd >= spend.max) {
    return t('bots.goals.outOfMoney', 'Stopped at its {{limit}} limit', {
      limit: goalMoney(spend.max)
    })
  }
  if (spend?.unknown) {
    return t('bots.goals.unmeasured', 'Stopped: Ceruden can’t tell what it costs')
  }
  return t('bots.goals.spent', 'Not done after {{count}} checks', {
    count: goal.max,
    defaultValue_one: 'Not done after {{count}} check'
  })
}

/** A goal that ended says how; an open one leaves the row its usual state. */
export function goalRowState(
  goal: BotAutomationRow['goal'],
  running: boolean,
  t: Translate
): BotRowState | null {
  if (!goal || running || goal.state === 'open') {
    return null
  }
  return goal.state === 'met'
    ? { kind: 'met', label: t('bots.goals.met', 'Done'), reason: goal.proof }
    : {
        kind: 'alert',
        label: spentLabel(goal, t)
      }
}

export function goalFacts(goal: BotAutomationRow['goal'], t: Translate): BotRowFact[] {
  return goal
    ? [
        { label: t('bots.goals.goal', 'Goal'), text: goal.outcome },
        {
          label: t('bots.goals.check', 'Check'),
          text: t('bots.goals.checkOf', '{{used}} of {{max}}', { used: goal.used, max: goal.max })
        },
        ...(goal.spend
          ? [
              {
                label: t('bots.goals.spend', 'Spent'),
                text: t('bots.goals.spendOf', 'About {{used}} of {{max}}', {
                  used: goalMoney(goal.spend.usd),
                  max: goalMoney(goal.spend.max)
                })
              }
            ]
          : [])
      ]
    : []
}
