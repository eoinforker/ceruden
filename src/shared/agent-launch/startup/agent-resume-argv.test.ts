import { describe, expect, it } from 'vitest'
import {
  agentForksConversations,
  agentForksThroughChat,
  getAgentResumeLaunchModelArgs
} from './agent-resume-argv'

describe('agent-resume-argv', () => {
  it('retains double-dash, Antigravity single-dash -model, and Gemini -m flags', () => {
    expect(getAgentResumeLaunchModelArgs('claude', ['--model', 'opus'])).toEqual([
      '--model',
      'opus'
    ])
    expect(getAgentResumeLaunchModelArgs('claude', ['-m', 'opus'])).toEqual([])
    expect(getAgentResumeLaunchModelArgs('antigravity', ['-model', 'gemini-4-neon'])).toEqual([
      '-model',
      'gemini-4-neon'
    ])
    expect(getAgentResumeLaunchModelArgs('antigravity', ['-model=gemini-4-neon'])).toEqual([
      '-model=gemini-4-neon'
    ])
    expect(getAgentResumeLaunchModelArgs('antigravity', ['--model=gemini-4-neon'])).toEqual([
      '--model=gemini-4-neon'
    ])
    expect(getAgentResumeLaunchModelArgs('gemini', ['-m', 'gemini-3.1-pro-preview'])).toEqual([
      '-m',
      'gemini-3.1-pro-preview'
    ])
    expect(getAgentResumeLaunchModelArgs('gemini', ['--model=gemini-3.1-pro-preview'])).toEqual([
      '--model=gemini-3.1-pro-preview'
    ])
    expect(getAgentResumeLaunchModelArgs('gemini', ['-m'])).toEqual([])
    expect(getAgentResumeLaunchModelArgs('gemini', ['-m=foo'])).toEqual(['-m=foo'])
    expect(getAgentResumeLaunchModelArgs('claude', ['-m=foo'])).toEqual([])
    expect(getAgentResumeLaunchModelArgs('gemini', ['--', '-m', 'foo'])).toEqual([])
    expect(getAgentResumeLaunchModelArgs('gemini', ['-m', '--other'])).toEqual([])
    expect(getAgentResumeLaunchModelArgs('gemini', ['--model='])).toEqual([])
    expect(getAgentResumeLaunchModelArgs('gemini', ['-m='])).toEqual([])
    expect(getAgentResumeLaunchModelArgs('gemini', ['-m', 'first', '-m', 'second'])).toEqual([
      '-m',
      'second'
    ])
    expect(getAgentResumeLaunchModelArgs('gemini', ['-m', 'first', '--model='])).toEqual([
      '-m',
      'first'
    ])
  })

  it('enables chat-mediated CLI fork for antigravity', () => {
    expect(agentForksThroughChat('antigravity')).toBe(true)
    expect(agentForksConversations('antigravity')).toBe(true)
  })
})
