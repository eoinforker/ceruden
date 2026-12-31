import { describe, expect, it } from 'vitest'
import { AcpAgentError } from '../transport/acp-errors'
import { GEMINI_ACP_DIALECT } from './gemini-dialect'

const NOW = 1_700_000_000_000

describe('GEMINI_ACP_DIALECT', () => {
  it('configures compaction, withheld commands, elicitation, and file mention linking', () => {
    expect(GEMINI_ACP_DIALECT.compactCommand).toBe('/compress')
    expect(GEMINI_ACP_DIALECT.withheldCommands).toEqual(['compress', 'clear', 'reset', 'new'])
    expect(GEMINI_ACP_DIALECT.clientCapabilities?.elicitation?.form).toBeDefined()
    expect(GEMINI_ACP_DIALECT.linksFileMentions).toBe(true)
  })

  it('classifies 429 and RESOURCE_EXHAUSTED prompt failures with parsed reset wait', () => {
    expect(
      GEMINI_ACP_DIALECT.promptFailure?.(
        new AcpAgentError(429, 'Quota exceeded. Please retry in 2m30s.'),
        NOW
      )
    ).toEqual({
      stopReason: 'rate_limit',
      usageLimit: { resetsAt: NOW + 150_000 }
    })

    expect(
      GEMINI_ACP_DIALECT.promptFailure?.(new AcpAgentError(429, 'Too many requests'), NOW)
    ).toEqual({
      stopReason: 'rate_limit'
    })

    expect(
      GEMINI_ACP_DIALECT.promptFailure?.(
        new AcpAgentError(-32603, 'Internal error', {
          error: { status: 'RESOURCE_EXHAUSTED', message: 'Weekly limit reached. Resets in 1h.' }
        }),
        NOW
      )
    ).toEqual({
      stopReason: 'rate_limit',
      usageLimit: { window: 'weekly', resetsAt: NOW + 3_600_000 }
    })

    expect(
      GEMINI_ACP_DIALECT.promptFailure?.(
        new AcpAgentError(-32603, 'RESOURCE_EXHAUSTED: insufficient_quota'),
        NOW
      )
    ).toEqual({ stopReason: 'error' })

    expect(
      GEMINI_ACP_DIALECT.promptFailure?.(new AcpAgentError(500, 'Backend failed'), NOW)
    ).toBeUndefined()

    expect(
      GEMINI_ACP_DIALECT.promptFailure?.(
        new AcpAgentError(-32603, 'Internal error', {
          status: 429,
          error: { status: 'RESOURCE_EXHAUSTED', message: 'Quota exceeded. Try again in 45s' }
        }),
        NOW
      )
    ).toEqual({ stopReason: 'rate_limit', usageLimit: { resetsAt: NOW + 45_000 } })

    expect(
      GEMINI_ACP_DIALECT.promptFailure?.(
        new AcpAgentError(-32603, 'Internal error', {
          status: 'RESOURCE_EXHAUSTED',
          error: 'Try again in 45s'
        }),
        NOW
      )
    ).toEqual({ stopReason: 'rate_limit', usageLimit: { resetsAt: NOW + 45_000 } })

    expect(
      GEMINI_ACP_DIALECT.promptFailure?.(
        new AcpAgentError(429, 'RESOURCE_EXHAUSTED: insufficient_quota'),
        NOW
      )
    ).toEqual({ stopReason: 'error' })

    expect(
      GEMINI_ACP_DIALECT.promptFailure?.(new AcpAgentError(429, 'insufficient credits'), NOW)
    ).toEqual({ stopReason: 'error' })
  })
})
