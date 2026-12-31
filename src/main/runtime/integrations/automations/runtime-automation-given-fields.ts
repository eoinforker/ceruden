import type { AutomationCreateInput } from '../../../../shared/automations/automation-definition'

type RuleFields = Pick<AutomationCreateInput, 'bot' | 'on' | 'once' | 'goal'>

/** Only the fields that were given: a stored key with no value would read as a set one. */
export function givenRuleFields({ bot, on, once, goal }: RuleFields): RuleFields {
  return {
    ...(bot ? { bot } : {}),
    ...(on ? { on } : {}),
    ...(once ? { once } : {}),
    ...(goal ? { goal } : {})
  }
}
