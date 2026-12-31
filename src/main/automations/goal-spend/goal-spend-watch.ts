// Keeps a goal to its spending limit: measured before each check, and every tick while one works.
import type { AutomationUsageClient } from '../../../shared/backend/backend-service-contract'
import type { SessionSpend } from '../../../shared/backend/backend-service-constants'
import type { Automation } from '../../../shared/automations/automation-definition'
import {
  goalCountsRun,
  goalOverSpend,
  type AutomationGoal,
  type AutomationGoalSpent
} from '../../../shared/automations/automation-goal'
import {
  isFinalAutomationRunStatus,
  type AutomationRun
} from '../../../shared/automations/history/automation-run'
import type { AgentSessionProviderHandleChain } from '../../../shared/agent-session/lifecycle/provider-handles/agent-session-provider-handle'
import type { Store } from '../../persistence/loading-store/store'

/** Smaller changes are not worth a write. */
const SAVED_STEP_USD = 0.005
/** Agents may save their last turn a few seconds after it ends. */
const FLUSH_GRACE_MS = 60_000
const READ_AGAIN_MS = 14_000
const READS_PER_TICK = 4

export type GoalSpendDeps = {
  store: Pick<Store, 'listAutomations' | 'listAutomationRuns' | 'updateAutomation'>
  claude: AutomationUsageClient | null
  codex: AutomationUsageClient | null
  recordOf: (
    chatSessionId: string
  ) => { provider: string; providerHandleChain: AgentSessionProviderHandleChain } | null
  stopTurn: (chatSessionId: string) => Promise<unknown>
  onChanged: (automationId: string) => void
}

export class GoalSpendWatch {
  private checking: Promise<void> | null = null

  constructor(private readonly deps: GoalSpendDeps) {}

  /** Called every minute; while a check with a limit works, it is read again in between. */
  tick(): void {
    this.checking ??= this.watchForOneTick()
      .catch((error: unknown) =>
        console.error('[automations] could not check goal spending', error)
      )
      .finally(() => (this.checking = null))
  }

  /** The goal as a check of it is about to start, which is watched from its first seconds. */
  async measureBeforeCheck(automationId: string): Promise<AutomationGoal | undefined> {
    const goal = await this.measure(automationId)
    if (goal?.maxSpendUsd !== undefined) {
      this.tick()
    }
    return goal
  }

  private async watchForOneTick(): Promise<void> {
    for (let left = READS_PER_TICK; (await this.stopOverspent()) && --left > 0;) {
      await new Promise((resolve) => setTimeout(resolve, READ_AGAIN_MS).unref())
    }
  }

  /** The goal with what it has spent so far; one without a limit is returned as it is. */
  async measure(automationId: string): Promise<AutomationGoal | undefined> {
    const automation = this.find(automationId)
    if (!automation?.goal || automation.goal.maxSpendUsd === undefined || automation.goal.met) {
      return automation?.goal
    }
    const { startedAt } = automation.goal
    // Fails closed: a limit nothing can measure must not let the goal go on.
    const spent = await this.read(automation).catch((): Omit<AutomationGoalSpent, 'at'> => ({
      usd: automation.goal?.spent?.usd ?? 0,
      unknown: true
    }))
    const current = this.find(automationId)
    if (current?.goal?.startedAt !== startedAt || current.goal.met) {
      return current?.goal
    }
    const before = current.goal.spent
    if (
      before &&
      Math.abs(before.usd - spent.usd) < SAVED_STEP_USD &&
      before.unknown === spent.unknown
    ) {
      return current.goal
    }
    const { goal } = this.deps.store.updateAutomation(automationId, {
      goalPatch: { spent: { ...spent, at: Date.now() } }
    })
    this.deps.onChanged(automationId)
    return goal
  }

  /** Stops the agent of a check that is past its goal's limit; true while any goal may still spend. */
  async stopOverspent(): Promise<boolean> {
    let watching = false
    for (const { id, goal, bot, enabled } of this.deps.store.listAutomations()) {
      // A chat it shares may be answering its owner, so only a check's own conversation is stopped.
      if (goal?.maxSpendUsd === undefined || goal.met || bot?.runsIn !== 'new') {
        continue
      }
      const openRuns = (): AutomationRun[] =>
        this.deps.store
          .listAutomationRuns(id)
          .filter((run) => !isFinalAutomationRunStatus(run.status) && run.chatSessionId)
      if (openRuns().length === 0) {
        watching ||= enabled && !goalOverSpend(goal)
        continue
      }
      watching = true
      const measured = await this.measure(id)
      // One failed reading can be a hiccup; two in a row cannot be let run on.
      const unreadable = goal.spent?.unknown && measured?.spent?.unknown
      if (measured && (goalOverSpend(measured) || unreadable)) {
        for (const { chatSessionId } of openRuns()) {
          await this.deps.stopTurn(chatSessionId ?? '')
        }
      }
    }
    return watching
  }

  /** Run now on a goal that is out of money would only be stopped again. */
  async assertMoneyLeft(automationId: string): Promise<void> {
    const goal = await this.measureBeforeCheck(automationId)
    if (goal && !goal.met && goalOverSpend(goal)) {
      throw new Error('This goal has used up its spending limit. Raise the limit to go on.')
    }
  }

  private find(automationId: string): Automation | undefined {
    return this.deps.store.listAutomations().find((entry) => entry.id === automationId)
  }

  private async read(automation: Automation): Promise<Omit<AutomationGoalSpent, 'at'>> {
    const { goal, bot, id } = automation
    const now = Date.now()
    let usd = 0
    let unknown = false
    const windows: Record<'claude' | 'codex', SpendWindow[]> = { claude: [], codex: [] }
    for (const run of this.deps.store.listAutomationRuns(id)) {
      if (!goal || !goalCountsRun(goal, run) || !run.chatSessionId) {
        continue
      }
      const settledAt = run.usage?.collectedAt ?? null
      const settled =
        run.status === 'completed' && settledAt !== null && now - settledAt > FLUSH_GRACE_MS
      const record = this.deps.recordOf(run.chatSessionId)
      const ids = new Set(record?.providerHandleChain.map(({ handle }) => handle.nativeId))
      if (!record || (record.provider !== 'claude' && record.provider !== 'codex')) {
        unknown ||= settled || record !== null
        continue
      }
      for (const sessionId of ids) {
        windows[record.provider].push({
          id: sessionId,
          from: run.startedAt ?? run.createdAt,
          // Its own conversation may go on in the background; a shared chat goes on to other things.
          to: bot?.runsIn === 'new' ? null : settledAt,
          mustExist: settled && ids.size === 1
        })
      }
    }
    for (const provider of ['claude', 'codex'] as const) {
      if (windows[provider].length === 0) {
        continue
      }
      const client = this.deps[provider]
      if (!client) {
        unknown = true
        continue
      }
      const answers: SessionSpend[] = await client.getSessionSpend({
        sessions: windows[provider].map(({ id, from, to }) => ({ id, from, to }))
      })
      for (const [index, answer] of answers.entries()) {
        usd += answer.costUsd
        unknown ||= answer.unpriced || (!answer.found && windows[provider][index].mustExist)
      }
    }
    return { usd, ...(unknown ? { unknown: true as const } : {}) }
  }
}

type SpendWindow = { id: string; from: number; to: number | null; mustExist: boolean }
