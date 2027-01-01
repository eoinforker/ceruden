import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  AGENT_SESSION_EXIT_CONTINUATION_MESSAGE,
  AGENT_SESSION_EXIT_CONTINUATION_NOTE,
  AGENT_SESSION_EXIT_CONTINUATION_SPENT_NOTE
} from '../../../../shared/agent-session/lifecycle/stopping/agent-session-exit-continuation'
import { createCodexJournalTranslator } from '../../../codex/structured/journal/codex-structured-journal-translation'
import {
  HOST_TEST_NOW as NOW,
  HOST_TEST_SESSION as SESSION,
  HOST_TEST_THREAD as THREAD
} from '../host/testing/structured-agent-session-host-test-data.test-fixture'
import { createQueuedMessageTestRig } from '../host/testing/structured-agent-session-queued-message-rig.test-fixture'
import { eventually } from '../host/testing/structured-agent-session-queued-message-rig-provider.test-fixture'
import { createStructuredAgentSessionLogger } from '../host/structured-agent-session-logger'
import { agentSessionFailureFact } from '../../../../shared/agent-session/failures/agent-session-failure'
import {
  StructuredAgentSessionExitContinuation,
  isExitCutTurn
} from './structured-agent-session-exit-continuation'

const PAUSE = 500
let enabled = true
let heldElsewhere = false
let rig: Awaited<ReturnType<typeof createQueuedMessageTestRig>>
let continuation: StructuredAgentSessionExitContinuation
let clock = NOW

beforeEach(async () => {
  enabled = true
  heldElsewhere = false
  continuation = new StructuredAgentSessionExitContinuation({
    host: () => rig.host,
    enabled: () => enabled,
    heldElsewhere: () => heldElsewhere,
    logger: createStructuredAgentSessionLogger(),
    now: () => clock,
    delayMs: PAUSE
  })
  rig = await createQueuedMessageTestRig({
    now: () => ++clock,
    restartable: true,
    onRequestFailure: continuation.onRequestFailure
  })
  await rig.store.setSessionTabVisibility(SESSION, true)
})

afterEach(async () => {
  continuation.stop()
  await rig.dispose()
})

const live = () => rig.host.collaboratorsForTests().sessions.get(SESSION)!

/** Opens the turn a send just asked for. */
async function startTurn(clientMessageId: string, name: string): Promise<void> {
  await eventually(() => expect(live().child?.phase).toBe('ready'))
  const events = rig.providerEvents()
  const translator = createCodexJournalTranslator({
    sink: events,
    primaryThreadId: () => THREAD,
    sessionId: SESSION,
    now: () => ++clock
  })
  await rig.settleAccepted(clientMessageId, name)
  translator.handle({
    type: 'notification',
    sessionId: SESSION,
    threadId: THREAD,
    method: 'turn/started',
    params: { threadId: THREAD, turn: { id: `turn-${name}`, status: 'inProgress' } },
    observedAt: ++clock
  })
  expect(await events.written!()).toEqual({ ok: true })
  translator.dispose()
}

async function die(): Promise<void> {
  const { fence, generation } = live().child!
  await rig.host.handleAdapterEvent({
    type: 'ended',
    sessionId: SESSION,
    fence,
    acquisitionGeneration: generation!,
    cause: 'unexpected-exit',
    reason: 'killed',
    observedAt: ++clock
  })
}

/** Ids of the continuations the provider was handed, oldest first. */
const continued = (): string[] =>
  rig.dispatch.mock.calls
    .filter(([request]) =>
      JSON.stringify(request.body).includes(AGENT_SESSION_EXIT_CONTINUATION_MESSAGE)
    )
    .map(([request]) => request.clientMessageId)

const notes = async (): Promise<string[]> => {
  const page = await rig.host.history({ sessionId: SESSION, direction: 'tail' })
  return page.ok
    ? page.page.items.flatMap(({ body }) => (body.kind === 'status' ? [body.text] : []))
    : []
}

// ast-grep-ignore: test-no-real-time-wait -- nothing happening has no condition to wait on; the restart's own pause must pass
const settled = () => new Promise((resolve) => setTimeout(resolve, PAUSE * 2))

it('restarts an agent that dies mid-turn, and gives up after two tries', async () => {
  await startTurn(await rig.workingSend(), 'one')
  await die()
  await eventually(() => expect(continued()).toHaveLength(1))
  expect(await notes()).toContain(AGENT_SESSION_EXIT_CONTINUATION_NOTE)

  await startTurn(continued()[0]!, 'two')
  await die()
  await eventually(() => expect(continued()).toHaveLength(2))

  await startTurn(continued()[1]!, 'three')
  await die()
  await eventually(async () =>
    expect(await notes()).toContain(AGENT_SESSION_EXIT_CONTINUATION_SPENT_NOTE)
  )
  expect(continued()).toHaveLength(2)
})

it("lets the person's own message win", async () => {
  await startTurn(await rig.workingSend(), 'one')
  await die()
  await rig.send('never mind, do this instead').result
  await settled()
  expect(continued()).toEqual([])
})

it('leaves an agent the person stopped', async () => {
  await startTurn(await rig.workingSend(), 'one')
  await rig.stop().catch(() => undefined)
  await die()
  await settled()
  expect(continued()).toEqual([])
})

it('does nothing when switched off or held elsewhere before the restart', async () => {
  await startTurn(await rig.workingSend(), 'one')
  await die()
  enabled = false
  await settled()
  expect(continued()).toEqual([])

  enabled = true
  heldElsewhere = true
  await startTurn(await rig.workingSend(), 'two')
  await die()
  await settled()
  expect(continued()).toEqual([])
})

it('only classifies proven mid-turn unexpected provider exits as exit-cut turns', () => {
  const baseDeath = {
    generation: 'gen-1',
    fence: 1,
    rootGone: true,
    cause: 'exit' as const,
    reason: 'SIGKILL',
    duringStartup: false,
    endedAt: { epoch: 'e1', sequence: 1 }
  }
  expect(
    isExitCutTurn({
      kind: 'turn',
      outcome: 'interruption',
      death: { ...baseDeath, failure: agentSessionFailureFact('providerExited') }
    })
  ).toBe(true)
  expect(
    isExitCutTurn({
      kind: 'turn',
      outcome: 'interruption',
      death: { ...baseDeath, outcomeLost: true }
    })
  ).toBe(false)
  expect(
    isExitCutTurn({
      kind: 'turn',
      outcome: 'interruption',
      death: { ...baseDeath, duringStartup: true }
    })
  ).toBe(false)
  expect(
    isExitCutTurn({
      kind: 'turn',
      outcome: 'interruption',
      death: { ...baseDeath, failure: agentSessionFailureFact('notSignedIn') }
    })
  ).toBe(false)
  expect(
    isExitCutTurn({
      kind: 'turn',
      outcome: 'interruption',
      death: { ...baseDeath, cause: 'user-stop' }
    })
  ).toBe(false)
  expect(
    isExitCutTurn({
      kind: 'turn',
      outcome: 'failure',
      death: baseDeath
    })
  ).toBe(false)
})
