// --goal, --max-checks, --max-spend and --goal-met: a bot automation that keeps going until what it names is true.
import {
  GOAL_DEFAULT_CHECKS,
  GOAL_MAX_CHECKS,
  GOAL_MAX_SPEND_USD,
  GOAL_TEXT_MAX_LENGTH,
  type AutomationGoalInput,
  type AutomationGoalPatch
} from '../../shared/automations/automation-goal'
import { getOptionalStringFlagAllowingEmpty } from '../arguments/flags'
import { getOptionalPositiveIntegerValueFlag } from '../orchestration/numeric-flags'
import type { Automation } from '../../shared/automations/automation-definition'
import { terminalSafeLine } from '../../shared/terminal/output/terminal-safe-text'
import { RuntimeClientError } from '../runtime/connection/types'

type Flags = Map<string, string | boolean>

function goalText(flags: Flags, name: 'goal' | 'goal-met'): string | undefined {
  const text = getOptionalStringFlagAllowingEmpty(flags, name)?.trim()
  if (text === undefined) {
    return undefined
  }
  if (!text || text.length > GOAL_TEXT_MAX_LENGTH) {
    throw new RuntimeClientError(
      'invalid_argument',
      `--${name} takes 1 to ${GOAL_TEXT_MAX_LENGTH} characters`
    )
  }
  return text
}

function maxChecks(flags: Flags): number | undefined {
  const checks = getOptionalPositiveIntegerValueFlag(flags, 'max-checks')
  if (checks !== undefined && checks > GOAL_MAX_CHECKS) {
    throw new RuntimeClientError('invalid_argument', `--max-checks is at most ${GOAL_MAX_CHECKS}`)
  }
  return checks
}

/** Dollars at list prices; null for `none`, which takes the limit off. */
function maxSpend(flags: Flags): number | null | undefined {
  const text = getOptionalStringFlagAllowingEmpty(flags, 'max-spend')?.trim()
  if (text === undefined) {
    return undefined
  }
  if (text === 'none') {
    return null
  }
  const usd = /^\$?\d+(\.\d{1,2})?$/.test(text) ? Number(text.replace('$', '')) : 0
  if (usd <= 0 || usd > GOAL_MAX_SPEND_USD) {
    throw new RuntimeClientError(
      'invalid_argument',
      `--max-spend takes dollars, such as 5 or 2.50, up to ${GOAL_MAX_SPEND_USD}`
    )
  }
  return usd
}

export function getGoalFlags(flags: Flags): AutomationGoalInput | undefined {
  const outcome = goalText(flags, 'goal')
  const checks = maxChecks(flags)
  const spend = maxSpend(flags)
  if (outcome === undefined) {
    if (spend !== undefined) {
      throw new RuntimeClientError('invalid_argument', '--max-spend needs --goal')
    }
    if (checks !== undefined) {
      throw new RuntimeClientError('invalid_argument', '--max-checks needs --goal')
    }
    return undefined
  }
  if (!flags.has('bot') || flags.has('once')) {
    throw new RuntimeClientError('invalid_argument', '--goal needs --bot, and no --once')
  }
  return {
    outcome,
    maxChecks: checks ?? GOAL_DEFAULT_CHECKS,
    ...(typeof spend === 'number' ? { maxSpendUsd: spend } : {})
  }
}

export function getGoalEditFlags(flags: Flags): AutomationGoalPatch | undefined {
  const outcome = goalText(flags, 'goal')
  const met = goalText(flags, 'goal-met')
  const checks = maxChecks(flags)
  const spend = maxSpend(flags)
  if ([outcome, met, checks, spend].every((value) => value === undefined)) {
    return undefined
  }
  return {
    ...(outcome !== undefined ? { outcome } : {}),
    ...(checks !== undefined ? { maxChecks: checks } : {}),
    ...(spend !== undefined ? { maxSpendUsd: spend } : {}),
    ...(met !== undefined ? { met } : {})
  }
}

export function formatGoal({ goal }: Pick<Automation, 'goal'>): string[] {
  if (!goal) {
    return []
  }
  const outcome = terminalSafeLine(goal.outcome)
  const { maxSpendUsd, spent } = goal
  const limit = maxSpendUsd === undefined ? '' : ` or $${maxSpendUsd.toFixed(2)}`
  return goal.met
    ? [`goal met: ${outcome}`, `proof: ${terminalSafeLine(goal.met.proof)}`]
    : [
        `goal: ${outcome} (stops after ${goal.maxChecks} checks${limit})`,
        ...(maxSpendUsd !== undefined && spent
          ? [
              `spent: about $${spent.usd.toFixed(2)}${spent.unknown ? ', not all of it measured' : ''}`
            ]
          : [])
      ]
}
