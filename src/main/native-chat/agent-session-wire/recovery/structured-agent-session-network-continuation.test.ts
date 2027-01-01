import { afterEach, beforeEach, expect, it } from 'vitest'
import {
  agentSessionFailureFact,
  type AgentSessionFailureFact
} from '../../../../shared/agent-session/failures/agent-session-failure'
import { agentSessionFailureWords } from '../../../../shared/agent-session/failures/agent-session-failure-words'
import { readAgentJournalTurn } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import {
  AGENT_JOURNAL_THREAD_SCOPE,
  type AgentJournalStatusItem
} from '../../../../shared/agent-session/journal/agent-session-journal-types'
import {
  AGENT_SESSION_NETWORK_CONTINUATION_MESSAGE,
  AGENT_SESSION_NETWORK_CONTINUATION_NOTE,
  AGENT_SESSION_NETWORK_CONTINUATION_SPENT_NOTE
} from '../../../../shared/agent-session/lifecycle/stopping/agent-session-network-continuation'
import { createCodexJournalTranslator } from '../../../codex/structured/journal/codex-structured-journal-translation'
import {
  HOST_TEST_NOW as NOW,
  HOST_TEST_SESSION as SESSION,
  HOST_TEST_THREAD as THREAD
} from '../host/testing/structured-agent-session-host-test-data.test-fixture'
import { createQueuedMessageTestRig } from '../host/testing/structured-agent-session-queued-message-rig.test-fixture'
import { eventually } from '../host/testing/structured-agent-session-queued-message-rig-provider.test-fixture'
import { createStructuredAgentSessionLogger } from '../host/structured-agent-session-logger'
import {
  NETWORK_CONTINUATION_DELAYS_MS,
  NETWORK_CONTINUATION_LIMIT,
  StructuredAgentSessionNetworkContinuation,
  isTransientNetworkFailureText,
  isTransientNetworkTurnFailure
} from './structured-agent-session-network-continuation'

const RETRY_DELAYS = [150, 200, 250] as const

let enabled = true
let heldElsewhere = false
let rig: Awaited<ReturnType<typeof createQueuedMessageTestRig>>
let continuation: StructuredAgentSessionNetworkContinuation
let clock = NOW

beforeEach(async () => {
  enabled = true
  heldElsewhere = false
  continuation = new StructuredAgentSessionNetworkContinuation({
    host: () => rig.host,
    enabled: () => enabled,
    heldElsewhere: () => heldElsewhere,
    logger: createStructuredAgentSessionLogger(),
    now: () => clock,
    retryDelaysMs: RETRY_DELAYS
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

async function failTurn(
  clientMessageId: string,
  name: string,
  status: AgentJournalStatusItem | AgentSessionFailureFact
): Promise<string> {
  await eventually(() => expect(live().child?.phase).toBe('ready'))
  const events = rig.providerEvents()
  const translator = createCodexJournalTranslator({
    sink: events,
    primaryThreadId: () => THREAD,
    sessionId: SESSION,
    now: () => ++clock
  })
  await rig.settleAccepted(clientMessageId, name)
  const turnId = `turn-${name}`
  translator.handle({
    type: 'notification',
    sessionId: SESSION,
    threadId: THREAD,
    method: 'turn/started',
    params: { threadId: THREAD, turn: { id: turnId, status: 'inProgress' } },
    observedAt: ++clock
  })
  expect(await events.written!()).toEqual({ ok: true })
  const page = await rig.host.history({ sessionId: SESSION, direction: 'tail' })
  const turnItemId = page.ok
    ? page.page.items.findLast((item) => readAgentJournalTurn(item.body)?.turnId === turnId)?.itemId
    : undefined
  expect(turnItemId).toBeDefined()
  const body: AgentJournalStatusItem =
    'kind' in status && status.kind === 'status'
      ? status
      : { kind: 'status', ...agentSessionFailureWords(status, { surface: 'row' }) }
  translator.handle({
    type: 'notification',
    sessionId: SESSION,
    threadId: THREAD,
    method: 'turn/completed',
    params: { threadId: THREAD, turn: { id: turnId, status: 'failed' } },
    observedAt: ++clock
  })
  events.appendItem({ provider: 'ceruden', clientMessageId: `err:${name}` }, body, {
    turnScope: { kind: 'turn', turnItemId: turnItemId! }
  })
  events.publish()
  expect(await events.written!()).toEqual({ ok: true })
  translator.dispose()
  return turnItemId!
}

const continued = (): string[] =>
  rig.dispatch.mock.calls
    .filter(([request]) =>
      JSON.stringify(request.body).includes(AGENT_SESSION_NETWORK_CONTINUATION_MESSAGE)
    )
    .map(([request]) => request.clientMessageId)

const notes = async (): Promise<string[]> => {
  const page = await rig.host.history({ sessionId: SESSION, direction: 'tail' })
  return page.ok
    ? page.page.items.flatMap(({ body }) => (body.kind === 'status' ? [body.text] : []))
    : []
}

// ast-grep-ignore: test-no-real-time-wait -- proving nothing retries requires letting the retry window pass
const settled = () => new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS[0] * 3))

it('exports an escalating 3-try backoff schedule spanning more than 30 seconds', () => {
  expect(NETWORK_CONTINUATION_LIMIT).toBe(3)
  expect(NETWORK_CONTINUATION_DELAYS_MS).toEqual([5_000, 12_000, 20_000])
  expect(NETWORK_CONTINUATION_DELAYS_MS.reduce((sum, ms) => sum + ms, 0)).toBe(37_000)
})

it('classifies only clearly transient network and upstream gateway failures as retryable', () => {
  const retryable = [
    'API Error: Connection error.',
    'Error: read ECONNRESET',
    'connect ETIMEDOUT 104.18.0.1:443',
    'getaddrinfo ENOTFOUND api.anthropic.com',
    'getaddrinfo EAI_AGAIN api.anthropic.com',
    'connect ECONNREFUSED 127.0.0.1:443',
    'connect EHOSTUNREACH 10.0.0.1:443',
    'connect ENETUNREACH',
    'write EPIPE',
    'UND_ERR_CONNECT_TIMEOUT',
    'UND_ERR_SOCKET',
    'socket hang up',
    'fetch failed',
    'Network error while streaming response',
    'Connection reset by peer',
    'Connection refused',
    'TypeError: terminated',
    'Request timed out.',
    'API Error: 502 Bad Gateway',
    'HTTP 503 Service Unavailable',
    '504 Gateway Timeout',
    'API Error: 520',
    'HTTP 522 Connection timed out',
    'HTTP 524 A Timeout Occurred',
    'API Error: 529 {"type":"error","error":{"type":"overloaded_error","message":"Overloaded"}}'
  ]
  for (const text of retryable) {
    expect(isTransientNetworkFailureText(text), text).toBe(true)
  }

  const nonRetryable = [
    '',
    'API Error: 400 {"type":"error","error":{"type":"invalid_request_error","message":"bad input"}}',
    'API Error: 401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}',
    'API Error: 403 Forbidden',
    'API Error: 404 not_found_error: model not found',
    'API Error: 422 Unprocessable Entity',
    'API Error: 429 {"type":"error","error":{"type":"rate_limit_error","message":"Too many requests"}}',
    'Not logged in. Please sign in again.',
    'Usage limit reached until 17:00',
    'Prompt is too long (context_length_exceeded)',
    'Blocked by safety policy',
    'Request terminated by user',
    'API Error: 500 Internal Server Error',
    'Unknown agent error'
  ]
  for (const text of nonRetryable) {
    expect(isTransientNetworkFailureText(text), text).toBe(false)
  }
})

it('uses providerFrame payloads without false positives on non-error JSON fields', () => {
  const makeSnapshot = (status: AgentJournalStatusItem) => ({
    items: [
      {
        itemId: 'turn-1',
        revision: 1,
        sequence: 1,
        observedAt: NOW,
        turnScope: AGENT_JOURNAL_THREAD_SCOPE,
        body: {
          kind: 'turn' as const,
          turnId: 'turn-1',
          state: 'completed' as const,
          outcome: 'failure' as const,
          startedAt: NOW,
          completedAt: NOW
        }
      },
      {
        itemId: 'err-1',
        revision: 1,
        sequence: 2,
        observedAt: NOW,
        turnScope: { kind: 'turn' as const, turnItemId: 'turn-1' },
        body: status
      }
    ],
    submissions: []
  })

  const claudeOverloaded = makeSnapshot({
    kind: 'status',
    tone: 'error',
    text: 'Provider request failed',
    providerFrame: {
      provider: 'claude',
      kind: 'message:result:error_during_execution',
      payload: {
        head: JSON.stringify({
          type: 'result',
          is_error: true,
          result: 'API Error: 529 overloaded_error',
          usage: { input_tokens: 401, output_tokens: 403 }
        }),
        byteLength: 128,
        digest: 'sha',
        truncated: false
      }
    }
  })
  expect(isTransientNetworkTurnFailure(claudeOverloaded, 'turn-1')).toBe(true)

  const codexRateLimit = makeSnapshot({
    kind: 'status',
    ...agentSessionFailureWords(agentSessionFailureFact('providerUnavailable'), { surface: 'row' }),
    providerFrame: {
      provider: 'codex',
      kind: 'notification:error',
      payload: {
        head: JSON.stringify({
          error: {
            message: 'Too many requests',
            codexErrorInfo: { rateLimitExceeded: { httpStatusCode: 429 } }
          }
        }),
        byteLength: 128,
        digest: 'sha',
        truncated: false
      }
    }
  })
  expect(isTransientNetworkTurnFailure(codexRateLimit, 'turn-1')).toBe(false)
})

it('auto-continues transient network failures across retries and stops after three tries', async () => {
  const networkError: AgentJournalStatusItem = {
    kind: 'status',
    tone: 'error',
    text: 'API Error: Connection error.'
  }

  await failTurn(await rig.workingSend(), 'one', networkError)
  await eventually(() => expect(continued()).toHaveLength(1))
  expect(await notes()).toContain(AGENT_SESSION_NETWORK_CONTINUATION_NOTE)

  await failTurn(continued()[0]!, 'two', {
    kind: 'status',
    tone: 'error',
    text: 'fetch failed: ECONNRESET'
  })
  await eventually(() => expect(continued()).toHaveLength(2))

  await failTurn(continued()[1]!, 'three', {
    kind: 'status',
    tone: 'error',
    text: 'API Error: 503 Service Unavailable'
  })
  await eventually(() => expect(continued()).toHaveLength(3))

  await failTurn(continued()[2]!, 'four', networkError)
  await eventually(async () =>
    expect(await notes()).toContain(AGENT_SESSION_NETWORK_CONTINUATION_SPENT_NOTE)
  )
  expect(continued()).toHaveLength(3)
})

it('does not retry auth, 400 invalid request, usage-limit, or rate-limit failures', async () => {
  const nonRetryableCases: [string, AgentJournalStatusItem | AgentSessionFailureFact][] = [
    ['auth', agentSessionFailureFact('notSignedIn')],
    [
      'bad-request',
      {
        kind: 'status',
        tone: 'error',
        text: 'API Error: 400 invalid_request_error: bad prompt'
      }
    ],
    [
      'usage-limit',
      agentSessionFailureFact('usageLimitReached', { usageLimit: { resetsAt: clock + 60_000 } })
    ],
    [
      'rate-limit',
      {
        kind: 'status',
        tone: 'error',
        text: 'API Error: 429 rate_limit_error'
      }
    ],
    ['model-unavailable', agentSessionFailureFact('modelUnavailable')],
    ['context-full', agentSessionFailureFact('contextFull')]
  ]

  for (const [label, failure] of nonRetryableCases) {
    await failTurn(await rig.workingSend(), label, failure)
  }
  await settled()
  expect(continued()).toEqual([])
})

it("cancels retry when the person's own message arrives during backoff", async () => {
  await failTurn(await rig.workingSend(), 'one', {
    kind: 'status',
    tone: 'error',
    text: 'Request timed out (ETIMEDOUT)'
  })
  await rig.send('never mind, do this instead').result
  await settled()
  expect(continued()).toEqual([])
})

it('cancels retry when the person clicks Stop during backoff', async () => {
  await failTurn(await rig.workingSend(), 'one', {
    kind: 'status',
    tone: 'error',
    text: 'API Error: Connection error.'
  })
  await rig.stop().catch(() => undefined)
  await settled()
  expect(continued()).toEqual([])
})

it('does nothing when disabled or held elsewhere', async () => {
  await failTurn(await rig.workingSend(), 'disabled', {
    kind: 'status',
    tone: 'error',
    text: 'API Error: Connection error.'
  })
  enabled = false
  await settled()
  expect(continued()).toEqual([])

  enabled = true
  heldElsewhere = true
  await failTurn(await rig.workingSend(), 'held', {
    kind: 'status',
    tone: 'error',
    text: 'API Error: Connection error.'
  })
  await settled()
  expect(continued()).toEqual([])
})
