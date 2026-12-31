// A goal: a bot automation that keeps running until what it names is true, or its checks are used up.
import type { AutomationRun } from './history/automation-run'
import type { Automation } from './automation-definition'

export const GOAL_DEFAULT_CHECKS = 20
/** Kept under the retained run history, which is what the checks are counted from. */
export const GOAL_MAX_CHECKS = 50
export const GOAL_TEXT_MAX_LENGTH = 2000
export const GOAL_MAX_SPEND_USD = 10_000

export type AutomationGoal = {
  /** What must be true for it to be done. */
  outcome: string
  maxChecks: number
  /** Runs made before this don't count: set when it starts, and again when it is started over. */
  startedAt: number
  /** At list prices; without it only the checks limit the goal. */
  maxSpendUsd?: number
  spent?: AutomationGoalSpent
  met?: { at: number; proof: string }
}

/** `unknown`: some of it has no price or could not be read, so `usd` is a lower bound. */
export type AutomationGoalSpent = { usd: number; at: number; unknown?: true }

export type AutomationGoalInput = Pick<AutomationGoal, 'outcome' | 'maxChecks' | 'maxSpendUsd'>
/** `maxSpendUsd: null` takes the limit off; only the host writes `spent`. */
export type AutomationGoalPatch = Partial<
  Pick<AutomationGoal, 'outcome' | 'maxChecks' | 'spent'>
> & {
  maxSpendUsd?: number | null
  met?: string
}

export type AutomationGoalProgress = {
  used: number
  max: number
  state: 'open' | 'met' | 'spent'
  /** Only with a spending limit. */
  spend?: { usd: number; max: number; unknown?: true }
}

type GoalRun = Pick<AutomationRun, 'createdAt' | 'status'>

/** A skipped run never started the bot, so it spends nothing; a failed one does, so a broken goal stops. */
export function goalCountsRun(goal: AutomationGoal, run: GoalRun): boolean {
  return run.createdAt >= goal.startedAt && !run.status.startsWith('skipped_')
}

export function goalChecksUsed(goal: AutomationGoal, runs: readonly GoalRun[]): number {
  return runs.filter((run) => goalCountsRun(goal, run)).length
}

export function goalOverSpend({ maxSpendUsd, spent }: AutomationGoal): boolean {
  return maxSpendUsd !== undefined && spent !== undefined && spent.usd >= maxSpendUsd
}

export function goalProgress(
  goal: AutomationGoal,
  runs: readonly GoalRun[]
): AutomationGoalProgress {
  const used = goalChecksUsed(goal, runs)
  const { maxSpendUsd, spent } = goal
  const spentOut = used >= goal.maxChecks || goalOverSpend(goal)
  const unmeasured = maxSpendUsd !== undefined && spent?.unknown === true
  return {
    used,
    max: goal.maxChecks,
    state: goal.met ? 'met' : spentOut || unmeasured ? 'spent' : 'open',
    ...(maxSpendUsd !== undefined
      ? {
          spend: {
            usd: spent?.usd ?? 0,
            max: maxSpendUsd,
            ...(spent?.unknown ? { unknown: true as const } : {})
          }
        }
      : {})
  }
}

export function goalEnded(
  goal: AutomationGoal | undefined,
  runs: () => readonly GoalRun[]
): boolean {
  return goal !== undefined && goalProgress(goal, runs()).state !== 'open'
}

/** The saved goal after an edit; turning a met one back on, or naming another outcome, starts it over. */
export function goalAfterUpdate(
  current: Pick<Automation, 'goal' | 'enabled'>,
  updates: { goalPatch?: AutomationGoalPatch; enabled?: boolean },
  now: number
): AutomationGoal | undefined {
  const { goal } = current
  const { met, maxSpendUsd, ...patch } = updates.goalPatch ?? {}
  if (!goal) {
    if (updates.goalPatch) {
      throw new Error('This automation has no goal. Make one with automations create --goal.')
    }
    return undefined
  }
  const next: AutomationGoal = { ...goal, ...patch }
  if (maxSpendUsd === null) {
    delete next.maxSpendUsd
    delete next.spent
  } else if (maxSpendUsd !== undefined) {
    next.maxSpendUsd = maxSpendUsd
  }
  if (met !== undefined) {
    return { ...next, met: { at: now, proof: met } }
  }
  const startsOver =
    (patch.outcome !== undefined && patch.outcome !== goal.outcome) ||
    (goal.met !== undefined && updates.enabled === true)
  if (!startsOver) {
    return next
  }
  const { met: _met, spent: _spent, ...open } = next
  return { ...open, startedAt: now }
}

export function agentSpendIsMeasured(agentId: string): boolean {
  return agentId === 'claude' || agentId === 'codex'
}

export function assertAutomationGoal(
  automation: Pick<Automation, 'goal' | 'bot' | 'once' | 'agentId'>
): void {
  if (automation.goal && (!automation.bot || automation.once)) {
    throw new Error('A goal needs a bot that runs more than once.')
  }
  const agent = automation.bot?.agentSetup?.agent ?? automation.agentId
  if (automation.goal?.maxSpendUsd !== undefined && !agentSpendIsMeasured(agent)) {
    throw new Error('A spending limit needs a bot that runs on Claude or Codex.')
  }
}

/** What each check is told, after the automation's own instructions. */
export function goalRunPrompt(automation: Pick<Automation, 'id' | 'goal'>, check: number): string {
  const { goal, id } = automation
  if (!goal) {
    return ''
  }
  const last = check >= goal.maxChecks
  return [
    '',
    '',
    `[Ceruden goal · check ${Math.min(check, goal.maxChecks)} of ${goal.maxChecks}]`,
    `Done means: ${goal.outcome}`,
    `Keep the plan and what you learned in goals/${id}.md in your folder. Read it first; on the first check, write a short plan there.`,
    'Look at the real state of things before anything else (run it, open it, read the numbers). Never go by an earlier note alone.',
    `If it is done, run: ceru automations edit ${id} --goal-met "<what you saw that proves it>". That stops the goal. Then say so here with the proof.`,
    'If it is not done, take the next step that gets closest to it, update the file, and end with one or two lines: what changed and what is next.',
    ...(goal.maxSpendUsd !== undefined
      ? [
          `Spending limit: about $${(goal.spent?.usd ?? 0).toFixed(2)} of $${goal.maxSpendUsd.toFixed(2)} used, at list prices. You are stopped at the limit, so take the cheapest step that moves it on and keep the plan file current.`
        ]
      : []),
    'If only your owner can unblock it, ask them one clear question here and end the turn.',
    ...(last
      ? [
          'This is the last check. If it is not done by the end, say plainly what is left and why, and what you would try next.'
        ]
      : [])
  ].join('\n')
}
