import { describe, expect, it, vi } from 'vitest'

vi.mock('../ipc/pty/provider/registry', () => ({ getPtySshConnectionId: () => null }))

const { terminalHoldsOnlyItsAgent } = await import('./agent-running-work')

const SHELL = 100
const at = (pid: number, ppid: number, startedAtMs: number, terminal: number | null = 200) => ({
  pid,
  ppid,
  startedAtMs,
  terminal
})
const shell = at(SHELL, 1, 0)
const agent = at(200, SHELL, 5_000)
const other = at(900, 1, 60_000, 901)

describe('terminalHoldsOnlyItsAgent', () => {
  it('allows an agent with the helpers it started with', () => {
    const helper = at(201, 200, 8_000)
    expect(terminalHoldsOnlyItsAgent([shell, agent, helper, other], SHELL)).toBe(true)
  })

  it.each([
    ['a command the agent started later', [at(201, 200, 60_000)]],
    ['a command under one of its helpers', [at(201, 200, 8_000), at(202, 201, 60_000)]],
    ['a server the user put in the background first', [at(201, SHELL, 1_000)]],
    ['a detached command still on this terminal', [at(201, 1, 60_000)]],
    ['a child whose start time could not be read', [at(201, 200, Number.NaN)]]
  ])('refuses with %s', (_case, extra) => {
    expect(terminalHoldsOnlyItsAgent([shell, agent, ...extra, other], SHELL)).toBe(false)
  })

  it('refuses a plain shell and a terminal it cannot find', () => {
    expect(terminalHoldsOnlyItsAgent([shell, other], SHELL)).toBe(false)
    expect(terminalHoldsOnlyItsAgent([other], SHELL)).toBe(false)
  })

  it('refuses a Windows terminal whose processes run inside Linux', () => {
    const windows = [
      { ...shell, terminal: null, name: 'wsl' },
      { ...agent, terminal: null, name: 'wsl' }
    ]
    expect(terminalHoldsOnlyItsAgent(windows, SHELL)).toBe(false)
  })
})
