import { describe, expect, it } from 'vitest'
import { ANTIGRAVITY_LAUNCH_SPEC } from '../../antigravity/antigravity-acp-launch-spec'
import { GEMINI_LAUNCH_SPEC } from '../../gemini/gemini-acp-launch-spec'
import { acpStructuredAgentDefinition } from './acp-structured-agent-definitions'

describe('acpStructuredAgentDefinition', () => {
  it('enables tip + portableFork for Antigravity and compaction for Gemini', () => {
    const agy = acpStructuredAgentDefinition(ANTIGRAVITY_LAUNCH_SPEC)
    expect(agy.capabilities.fork).toBe('tip')
    expect(agy.capabilities.portableFork).toBe(true)

    const gemini = acpStructuredAgentDefinition(GEMINI_LAUNCH_SPEC)
    expect(gemini.capabilities.compact).toBe(true)
  })
})
