import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import {
  HOST_TEST_NOW as NOW,
  HOST_TEST_SESSION as SESSION
} from '../host/testing/structured-agent-session-host-test-data.test-fixture'
import { createQueuedMessageTestRig } from '../host/testing/structured-agent-session-queued-message-rig.test-fixture'
import { eventually } from '../host/testing/structured-agent-session-queued-message-rig-provider.test-fixture'
import { appendUsageLimitedTurn } from '../host/testing/structured-agent-session-usage-limited-turn.test-fixture'
import { createStructuredAgentSessionLogger } from '../host/structured-agent-session-logger'
import {
  LIMIT_HANDOVER_SHORTEST_WAIT_MS,
  StructuredAgentSessionLimitHandover
} from './structured-agent-session-limit-handover'

const HOUR = 60 * 60_000
let rig: Awaited<ReturnType<typeof createQueuedMessageTestRig>>
let handover: StructuredAgentSessionLimitHandover
let installed: boolean
let considered: number
let checked: number
let clock = NOW

beforeEach(async () => {
  installed = true
  considered = 0
  checked = 0
  rig = await createQueuedMessageTestRig({ now: () => ++clock, restartable: true })
  await rig.store.setSessionTabVisibility(SESSION, true)
  vi.spyOn(rig.host, 'send')
  handover = new StructuredAgentSessionLimitHandover({
    host: () => rig.host,
    targetFor: () => 'claude',
    agentInstalled: async () => {
      checked++
      return installed
    },
    heldElsewhere: () => false,
    logger: createStructuredAgentSessionLogger(),
    now: () => clock,
    delayMs: 0
  })
})

afterEach(async () => {
  handover.stop()
  await rig.dispose()
})

const journal = () => rig.host.collaboratorsForTests().sessions.get(SESSION)!.journal

async function limited(
  resetsAt: number,
  name = 'limited',
  before?: () => Promise<unknown>
): Promise<void> {
  considered = 0
  const fence = rig.store.getRecord(SESSION)!.lease.runtimeFence
  await appendUsageLimitedTurn(journal(), { fence, name, resetsAt })
  const cut = await journal().reads.usageLimitCut()
  await before?.()
  const read = vi.spyOn(rig.host, 'journalReads').mockImplementation(async () => {
    considered++
    return journal().reads
  })
  handover.onRequestFailure({
    sessionId: SESSION,
    agent: 'codex',
    kind: 'turn',
    id: cut!.turnItemId,
    outcome: 'failure',
    read: async () => null
  })
  await eventually(() => expect(considered).toBeGreaterThan(0))
  read.mockRestore()
}

const handedTo = () =>
  vi
    .mocked(rig.host.send)
    .mock.calls.flatMap(([, input]) =>
      'targetSelection' in input ? [JSON.stringify(input.targetSelection)] : []
    )

it('hands a limited chat to the chosen agent', async () => {
  await limited(clock + 3 * HOUR)
  await eventually(() => expect(handedTo()).toEqual(['{"agent":"claude"}']))
})

it('leaves a chat whose limit is about to reset, or whose chosen agent is missing', async () => {
  await limited(clock + LIMIT_HANDOVER_SHORTEST_WAIT_MS / 2, 'short')
  installed = false
  await limited(clock + 3 * HOUR, 'missing')
  await eventually(() => expect(checked).toBe(1))
  installed = true
  await limited(clock + 3 * HOUR, 'long')
  await eventually(() => expect(handedTo()).toEqual(['{"agent":"claude"}']))
  expect(checked).toBe(2)
})

it("lets the person's own message win", async () => {
  await limited(clock + 3 * HOUR, 'answered', () => rig.send('do this instead').result)
  expect(checked).toBe(0)
  expect(handedTo()).toEqual([])
})
