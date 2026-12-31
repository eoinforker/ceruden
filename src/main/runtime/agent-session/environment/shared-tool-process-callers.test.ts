import { describe, expect, it } from 'vitest'
import { SharedToolProcessSession, sharedToolProcessCaller } from './shared-tool-process-callers'
import { pinProviderRelayFront } from '../../../provider-relay/provider-relay-front-pins'

const SEALED = {
  PATH: '/usr/bin',
  CERUDEN_AGENT_SESSION_ID: 'chat-a',
  CERUDEN_TERMINAL_HANDLE: 'structworker_a',
  CERUDEN_BOT_TOOLS_TOKEN: 'bot-a-secret',
  CERUDEN_STRUCTURED_SESSION: '1',
  CERUDEN_USER_DATA_PATH: '/ceruden-data',
  CERUDEN_CLI_COMMAND: '/ceruden-data/cli/bin/ceruden',
  CERUDEN_ENVIRONMENT: ''
}

function launched(sealed: Readonly<Record<string, string>> = SEALED, visualsPrompt?: string) {
  const writes: Record<string, string | null>[] = []
  const withdrawn: string[] = []
  const session = SharedToolProcessSession.forLaunch(
    {
      sharedToolProcess: {
        publishSessionEnv: async ({ providerSessionId, values }) => {
          writes.push({ ...values })
          return async () => {
            withdrawn.push(providerSessionId)
          }
        }
      }
    },
    sealed,
    undefined,
    visualsPrompt
  )!
  return { session, writes, withdrawn }
}

describe('SharedToolProcessSession', () => {
  it('gives tools only a token, which names its chat until the chat ends', async () => {
    const { session, writes, withdrawn } = launched()
    await session.publishFor({ link: { handle: { nativeId: 'hermes-1' } } })
    const tools = writes[0]
    // The shared process's own copy of any chat's identity is unset, and none reaches it.
    expect(tools).toMatchObject({
      CERUDEN_AGENT_SESSION_ID: null,
      CERUDEN_TERMINAL_HANDLE: null,
      CERUDEN_BOT_TOOLS_TOKEN: null,
      CERUDEN_STRUCTURED_SESSION: '1',
      CERUDEN_USER_DATA_PATH: '/ceruden-data',
      CERUDEN_CLI_COMMAND: '/ceruden-data/cli/bin/ceruden',
      CERUDEN_ENVIRONMENT: ''
    })
    expect(Object.values(tools)).not.toContain('bot-a-secret')
    expect(tools.PATH).toBeUndefined()
    const token = tools.CERUDEN_AGENT_SESSION_TOOL_TOKEN!
    expect(sharedToolProcessCaller(token)).toEqual({
      CERUDEN_AGENT_SESSION_ID: 'chat-a',
      CERUDEN_TERMINAL_HANDLE: 'structworker_a',
      CERUDEN_BOT_TOOLS_TOKEN: 'bot-a-secret'
    })
    expect(sharedToolProcessCaller(`${token}x`)).toBeNull()

    session.end()
    expect(sharedToolProcessCaller(token)).toBeNull()
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(withdrawn).toEqual(['hermes-1'])
  })

  it('withdraws a publish that lands after the chat ended', async () => {
    const { session, withdrawn } = launched()
    const publish = session.publishFor({ link: { handle: { nativeId: 'hermes-1' } } })
    session.end()
    await publish
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(withdrawn).toEqual(['hermes-1'])
  })

  it('keeps an earlier overlapping launch caller until that launch ends', async () => {
    const firstSealed = { ...SEALED, CERUDEN_AGENT_SESSION_SPAWN_TOKEN: 'spawn-1' }
    const secondSealed = { ...SEALED, CERUDEN_AGENT_SESSION_SPAWN_TOKEN: 'spawn-2' }
    const first = launched(firstSealed)
    const second = launched(secondSealed)
    await first.session.publishFor({ link: { handle: { nativeId: 'first' } } })
    await second.session.publishFor({ link: { handle: { nativeId: 'second' } } })
    pinProviderRelayFront({ chatKey: 'chat-a', spawnToken: 'spawn-1' }, 'daemon-a')
    expect(first.session.keepWith('chat-a', 'owner')).toBe(true)
    first.session.started()
    pinProviderRelayFront({ chatKey: 'chat-a', spawnToken: 'spawn-2' }, 'daemon-b')
    expect(second.session.keepWith('chat-a', 'owner')).toBe(true)
    second.session.started()
    const firstToken = first.writes[0].CERUDEN_AGENT_SESSION_TOOL_TOKEN!
    expect(sharedToolProcessCaller(firstToken)).toMatchObject({
      CERUDEN_AGENT_SESSION_ID: 'chat-a'
    })
    first.session.end()
    expect(sharedToolProcessCaller(firstToken)).toBeNull()
    second.session.end()
  })

  it('publishes per-session CERUDEN_CHAT_SCRATCH_DIR and visuals prompt, or null when visuals are off', async () => {
    const sealedWithVisuals = {
      ...SEALED,
      CERUDEN_CHAT_SCRATCH_DIR: '/ceruden-data/chat-scratch/abc'
    }
    const { session, writes } = launched(sealedWithVisuals, '## Inline visuals\nRead SKILL.md')
    await session.publishFor({ link: { handle: { nativeId: 'hermes-visuals' } } })
    expect(writes[0]).toMatchObject({
      CERUDEN_CHAT_SCRATCH_DIR: '/ceruden-data/chat-scratch/abc',
      cerudenVisualsPrompt: '## Inline visuals\nRead SKILL.md'
    })
    session.end()

    const { session: noVisuals, writes: noVisualsWrites } = launched(SEALED)
    await noVisuals.publishFor({ link: { handle: { nativeId: 'hermes-no-visuals' } } })
    expect(noVisualsWrites[0].CERUDEN_CHAT_SCRATCH_DIR).toBeNull()
    expect(noVisualsWrites[0].cerudenVisualsPrompt).toBeUndefined()
    noVisuals.end()
  })
})
