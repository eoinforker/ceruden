import type { Translate } from '@/i18n/use-translate'
import type { Automation } from '../../../../../shared/automations/automation-definition'
import { goalProgress } from '../../../../../shared/automations/automation-goal'
import type { AutomationRun } from '../../../../../shared/automations/history/automation-run'
import { goalFacts, goalRowState } from '../../bots/bot-goal'

/** What a goal's page shows: its facts, and how it ended when it has. */
export function automationDetailGoal(
  automation: Automation,
  runs: readonly AutomationRun[],
  t: Translate
): { ended: string | null; properties: { key: string; label: string; value: string }[] } {
  const { goal } = automation
  if (!goal) {
    return { ended: null, properties: [] }
  }
  const row = { outcome: goal.outcome, proof: goal.met?.proof, ...goalProgress(goal, runs) }
  const properties = goalFacts(row, t).map(({ label, text }) => ({
    key: label ?? '',
    label: label ?? '',
    value: String(text)
  }))
  if (goal.met) {
    const label = t('bots.goals.proof', 'Proof')
    properties.push({ key: label, label, value: goal.met.proof })
  }
  return { ended: goalRowState(row, false, t)?.label ?? null, properties }
}
