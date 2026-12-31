import { describe, expect, it, vi } from 'vitest'
import type { ClaudeSession } from '../claude-structured-session-state'
import {
  readClaudePrecomputeOptOut,
  syncClaudeTurnBackgroundCompaction
} from './claude-background-compaction'

describe('readClaudePrecomputeOptOut', () => {
  it('ignores flagSettings, detects explicit false from non-flag sources, and returns undefined on unreadable settings', () => {
    expect(readClaudePrecomputeOptOut(null)).toBeUndefined()
    expect(readClaudePrecomputeOptOut({})).toBeUndefined()
    expect(
      readClaudePrecomputeOptOut({
        sources: [
          { source: 'userSettings', settings: {} },
          { source: 'flagSettings', settings: { precomputeCompactionEnabled: false } }
        ]
      })
    ).toBe(false)

    expect(
      readClaudePrecomputeOptOut({
        sources: [
          { source: 'userSettings', settings: { precomputeCompactionEnabled: false } },
          { source: 'flagSettings', settings: { precomputeCompactionEnabled: true } }
        ]
      })
    ).toBe(true)

    expect(
      readClaudePrecomputeOptOut({
        sources: [{ source: 'projectSettings', settings: { precomputeCompactionEnabled: false } }]
      })
    ).toBe(true)
  })
})

describe('syncClaudeTurnBackgroundCompaction', () => {
  it('does not stall turn dispatch on pending startupSettings when enabling background compaction', async () => {
    const applyFlagSettings = vi.fn(async () => {})
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test only exercises background compaction fields on ClaudeSession.
    const session = {
      readOnly: false,
      startupSettings: new Promise<void>(() => {}),
      flagSettingsControl: 'supported',
      connection: { applyFlagSettings }
    } as unknown as ClaudeSession

    await syncClaudeTurnBackgroundCompaction({
      session,
      backgroundCompaction: () => true
    })
    expect(applyFlagSettings).not.toHaveBeenCalled()
  })

  it('awaits applyFlagSettings before dispatch when background compaction is explicitly disabled', async () => {
    const deferred = Promise.withResolvers<void>()
    const applyFlagSettings = vi.fn(() => deferred.promise)
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: test only exercises background compaction fields on ClaudeSession.
    const session = {
      readOnly: false,
      flagSettingsControl: 'supported',
      connection: { applyFlagSettings }
    } as unknown as ClaudeSession

    let settled = false
    const pending = syncClaudeTurnBackgroundCompaction({
      session,
      backgroundCompaction: () => false
    }).then(() => {
      settled = true
    })
    await vi.waitFor(() => {
      expect(applyFlagSettings).toHaveBeenCalledWith({ precomputeCompactionEnabled: false })
    })
    expect(settled).toBe(false)
    deferred.resolve()
    await pending
    expect(settled).toBe(true)
  })
})
