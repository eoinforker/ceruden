import { afterEach, describe, expect, it, vi } from 'vitest'
import { AgentConversationCopyError } from '../../native-chat/conversation-adoption/agent-conversation-copy-error'
import { AcpRpcError, isAcpAuthenticateFailure } from '../transport/acp-errors'
import { ACP_PROTOCOL_VERSION, type InitializeResponse } from '../generated/acp-protocol.generated'
import { noteAcpForkVersion } from '../capabilities/acp-fork-support'
import type { AcpStructuredConnection } from '../process/acp-structured-connection'
import type { AcpStructuredLaunch } from '../launch/acp-launch-invocation'
import type { AcpStructuredSessionAdapterDeps } from '../session/acp-structured-session-adapter-deps'
import { copyAcpConversation } from './acp-conversation-copy'

afterEach(() => {
  noteAcpForkVersion('antigravity', null)
})

function makeDeps(options: {
  initialized: InitializeResponse
  authMethod?: () => string | undefined
  authMethodUnavailableMessage?: string
  authenticate?: (methodId: string) => Promise<Record<string, never>>
  forkSession?: (sessionId: string, cwd: string) => Promise<string>
}): Pick<
  AcpStructuredSessionAdapterDeps,
  'spec' | 'readLaunch' | 'resolveLaunchArgs' | 'connect' | 'logger' | 'dataDirectory'
> {
  const spec = {
    agent: 'antigravity',
    authMethod: options.authMethod,
    authMethodBeforeSession: true as const,
    authMethodUnavailableMessage: options.authMethodUnavailableMessage,
    account: { resolve: async () => ({ variable: 'HOME', path: '/tmp' }) }
  } as unknown as AcpStructuredSessionAdapterDeps['spec']
  const connection = {
    initialize: vi.fn(async () => options.initialized),
    authenticate: vi.fn(options.authenticate ?? (async () => ({}))),
    forkSession: vi.fn(options.forkSession ?? (async () => 'sess-copy')),
    onExit: vi.fn(),
    close: vi.fn(async () => true),
    exited: false
  } as unknown as AcpStructuredConnection
  const launch = {
    spec,
    command: 'agy',
    args: ['acp'],
    prefixArgs: [],
    cwd: '/tmp',
    env: {},
    envToDelete: []
  } as unknown as AcpStructuredLaunch
  return {
    spec,
    dataDirectory: '/tmp',
    readLaunch: async () => launch,
    connect: () => connection
  }
}

const input = {
  identity: {
    sessionId: 'chat-1',
    workspaceId: 'w1',
    hostId: 'local',
    agent: 'antigravity' as const,
    providerHandle: null
  },
  targetSessionId: 'chat-2',
  providerSessionId: 'sess-orig',
  accountHome: { variable: 'HOME', path: '/tmp' }
}

describe('copyAcpConversation authMethodBeforeSession', () => {
  it('authenticates before forkSession when authMethodBeforeSession is set', async () => {
    const order: string[] = []
    const deps = makeDeps({
      initialized: {
        protocolVersion: ACP_PROTOCOL_VERSION,
        agentCapabilities: { sessionCapabilities: { fork: {} } },
        authMethods: [{ id: 'oauth-business', name: 'Workspace' }]
      },
      authMethod: () => 'oauth-business',
      authenticate: async (methodId) => {
        order.push(`auth:${methodId}`)
        return {}
      },
      forkSession: async () => {
        order.push('fork')
        return 'sess-copy'
      }
    })
    await expect(copyAcpConversation(deps, input, { track: () => undefined })).resolves.toEqual({
      sessionId: 'sess-copy'
    })
    expect(order).toEqual(['auth:oauth-business', 'fork'])
  })

  it('throws AgentConversationCopyError when required auth method is not advertised', async () => {
    const forkSession = vi.fn(async () => 'sess-copy')
    const deps = makeDeps({
      initialized: {
        protocolVersion: ACP_PROTOCOL_VERSION,
        agentCapabilities: { sessionCapabilities: { fork: {} } },
        authMethods: []
      },
      authMethod: () => 'oauth-business',
      authMethodUnavailableMessage: 'Update Antigravity for Workspace auth.',
      forkSession
    })
    await expect(copyAcpConversation(deps, input, { track: () => undefined })).rejects.toThrow(
      new AgentConversationCopyError('Update Antigravity for Workspace auth.')
    )
    expect(forkSession).not.toHaveBeenCalled()
  })

  it('does not misclassify authenticate -32601 failures as unsupported fork', async () => {
    const deps = makeDeps({
      initialized: {
        protocolVersion: ACP_PROTOCOL_VERSION,
        agentCapabilities: { sessionCapabilities: { fork: {} } },
        authMethods: [{ id: 'oauth-business', name: 'Workspace' }]
      },
      authMethod: () => 'oauth-business',
      authenticate: async () => {
        throw new AcpRpcError(-32601, 'authenticate not found')
      }
    })
    const error = await copyAcpConversation(deps, input, { track: () => undefined }).catch(
      (caught: unknown) => caught
    )
    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toBe('Antigravity could not copy this chat.')
    expect(isAcpAuthenticateFailure(error)).toBe(true)
  })
})
