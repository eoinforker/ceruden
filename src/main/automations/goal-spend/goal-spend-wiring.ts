import type { AutomationService } from '../automation-service'
import type { AutomationServiceOptions } from '../automation-service-options'
import type { Store } from '../../persistence/loading-store/store'
import { readAgentSessionRecordStore } from '../../runtime/orchestration/addressing/session-lineage/structured-session-lineage'
import { GoalSpendWatch } from './goal-spend-watch'

export function createGoalSpendWatch(
  service: Pick<AutomationService, 'publishAutomationsChanged'>,
  store: Store,
  opts: AutomationServiceOptions
): GoalSpendWatch {
  return new GoalSpendWatch({
    store,
    claude: opts.claudeUsage ?? null,
    codex: opts.codexUsage ?? null,
    recordOf: (sessionId) => readAgentSessionRecordStore()?.getRecord(sessionId) ?? null,
    stopTurn: async (sessionId) => {
      // The scheduler starts before any chat code is needed.
      const { botTurns } = await import('../../bots/bot-automation-sessions')
      if (botTurns.running(sessionId)) {
        await botTurns.stop(sessionId)
      }
    },
    onChanged: () => service.publishAutomationsChanged()
  })
}
