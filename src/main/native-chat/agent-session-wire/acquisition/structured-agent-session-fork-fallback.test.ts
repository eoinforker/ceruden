import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  noteAcpForkVersion,
  observeAcpForkSupport
} from '../../../acp/capabilities/acp-fork-support'
import { ACP_PROTOCOL_VERSION } from '../../../acp/generated/acp-protocol.generated'
import { AcpRpcError, markAcpAuthenticateFailure } from '../../../acp/transport/acp-errors'

const { admitMock, boundaryMock } = vi.hoisted(() => ({
  admitMock: vi.fn(),
  boundaryMock: vi.fn()
}))

vi.mock('./structured-agent-session-fork-source', () => ({
  admitStructuredAgentSessionFork: admitMock
}))
vi.mock('./structured-agent-session-fork-boundary', () => ({
  structuredAgentSessionForkBoundary: boundaryMock
}))

import { prepareStructuredAgentSessionFork } from './structured-agent-session-fork'

afterEach(() => {
  vi.resetAllMocks()
  noteAcpForkVersion('antigravity', null)
})

function makeHost(copyConversation: () => Promise<never>) {
  const prepareForkCopy = vi.fn(async ({ source }: { source: unknown }) => ({
    source,
    copied: true
  }))
  const record = {
    sessionId: 'chat-1',
    provider: 'antigravity',
    location: { workspaceId: 'w1', executionHostId: 'local' },
    accountHome: { variable: 'HOME', path: '/tmp' },
    options: {}
  }
  const host = {
    deps: {
      store: {
        getRecord: () => record,
        requireWritableRecord: () => record
      },
      agents: {
        capabilities: () => ({ fork: 'tip', portableFork: true })
      },
      adapter: { copyConversation: vi.fn(copyConversation) },
      journalDatabase: { prepareForkCopy },
      logger: { warn: vi.fn() }
    },
    withForkSourceAdmission: (_id: string, run: () => Promise<unknown>) => run()
  }
  const input = {
    host,
    sessionId: 'chat-1',
    throughItemId: 'item-1',
    agent: 'antigravity',
    location: record.location,
    envelope: { sessionId: 'chat-2' }
  } as unknown as Parameters<typeof prepareStructuredAgentSessionFork>[0]
  return { input, record, prepareForkCopy, copyConversation: host.deps.adapter.copyConversation }
}

function admission(record: Record<string, unknown>, capability: 'tip' | 'portable') {
  return {
    record,
    proof: {
      sessionId: 'chat-1',
      throughItemId: 'item-1',
      capability,
      retained: `retained-${capability}`,
      location: record.location,
      submissionsToken: 'tok-1'
    },
    metadata: { definition: { handleTransport: 'acp' } },
    transcriptImport: {},
    selected: { checkpoint: { selectedItemId: 'item-1', settled: true } },
    sourceHead: { handle: { nativeId: 'sess-orig' } },
    providerSessionId: 'sess-orig',
    requireCurrent: async () => ({ snapshot: { items: [], submissions: [] } }),
    fail: (message: unknown) => {
      throw typeof message === 'string' ? new Error(message) : message
    },
    throughItemId: 'item-1'
  }
}

describe('prepareStructuredAgentSessionFork portable fallback', () => {
  it('retries as portable when unsupported fork records unsupported capability on cold host', async () => {
    const { input, record, prepareForkCopy } = makeHost(async () => {
      observeAcpForkSupport('antigravity', {
        protocolVersion: ACP_PROTOCOL_VERSION,
        agentInfo: { name: 'agy', version: '0.1.0' }
      })
      throw new Error('This Antigravity version cannot copy a chat.', {
        cause: new AcpRpcError(-32601, 'session/fork is not advertised')
      })
    })
    admitMock
      .mockResolvedValueOnce(admission(record, 'tip'))
      .mockResolvedValueOnce(admission(record, 'portable'))

    const result = await prepareStructuredAgentSessionFork(input)
    expect(admitMock).toHaveBeenCalledTimes(2)
    expect(prepareForkCopy).toHaveBeenCalledWith({
      source: expect.objectContaining({ capability: 'portable' })
    })
    expect(result.adopt).toBeUndefined()
  })

  it('falls back inline to portable when -32601 occurs without cached unsupported version', async () => {
    const { input, record, prepareForkCopy } = makeHost(async () => {
      throw new Error('unsupported', { cause: new AcpRpcError(-32601, 'not supported') })
    })
    admitMock.mockResolvedValueOnce(admission(record, 'tip'))
    boundaryMock.mockReturnValueOnce({
      checkpoint: { selectedItemId: 'item-1', settled: true },
      retained: 'retained-portable-inline'
    })

    const result = await prepareStructuredAgentSessionFork(input)
    expect(admitMock).toHaveBeenCalledTimes(1)
    expect(prepareForkCopy).toHaveBeenCalledWith({
      source: expect.objectContaining({
        capability: 'portable',
        retained: 'retained-portable-inline'
      })
    })
    expect(result.adopt).toBeUndefined()
  })

  it('does not fall back to portable when -32601 is an authenticate failure', async () => {
    const { input, record, prepareForkCopy } = makeHost(async () => {
      throw new Error('auth failed', {
        cause: markAcpAuthenticateFailure(new AcpRpcError(-32601, 'authenticate unsupported'))
      })
    })
    admitMock.mockResolvedValueOnce(admission(record, 'tip'))

    await expect(prepareStructuredAgentSessionFork(input)).rejects.toThrow(
      'Antigravity could not copy this conversation. Try again.'
    )
    expect(prepareForkCopy).not.toHaveBeenCalled()
  })
})
