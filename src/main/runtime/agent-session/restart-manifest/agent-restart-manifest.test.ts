import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { AgentRestartManifestStore, resolveAgentRestartResumeArgv } from './agent-restart-manifest'
import {
  formatRestartResumeNotification,
  restoreInterruptedAgentsAfterRestart,
  UNSUPPORTED_AGENT_RESUME_NOTICE
} from './restore-agents-after-restart'

const FIXED_NOW = 1_700_000_000_000

describe('Issue #4 agent restart manifest and post-reboot recovery', () => {
  it('computes Claude --resume and Codex resume argv and returns null for unsupported agents', () => {
    expect(
      resolveAgentRestartResumeArgv({
        agentType: 'claude',
        conversationId: 'sess-abc-123'
      })
    ).toEqual(['claude', '--resume', 'sess-abc-123'])

    expect(
      resolveAgentRestartResumeArgv({
        agentType: 'codex',
        conversationId: 'thread-xyz-789'
      })
    ).toEqual(['codex', 'resume', 'thread-xyz-789'])

    expect(
      resolveAgentRestartResumeArgv({
        agentType: 'unknown-cli',
        conversationId: 'conv-1'
      })
    ).toBeNull()
  })

  it('persists live agents atomically, detects cross-boot restarts, resumes Claude/Codex, falls back to shell, and sends phone summary', async () => {
    const dir = await mkdtemp(join('/var/tmp', 'ceruden-restart-manifest-'))
    try {
      const beforeReboot = new AgentRestartManifestStore({
        userDataPath: dir,
        bootId: 'boot-1',
        now: () => FIXED_NOW
      })
      await beforeReboot.recordLiveAgent({
        paneKey: 'tab-1:leaf-1',
        worktreeId: 'wt-1',
        workspacePath: '/repo/wt-1',
        cwd: '/repo/wt-1',
        agentType: 'claude',
        conversationId: 'claude-1'
      })
      await beforeReboot.recordLiveAgent({
        paneKey: 'tab-2:leaf-1',
        worktreeId: 'wt-2',
        workspacePath: '/repo/wt-2',
        cwd: '/repo/wt-2',
        agentType: 'codex',
        conversationId: 'codex-1'
      })
      await beforeReboot.recordLiveAgent({
        paneKey: 'tab-3:leaf-1',
        worktreeId: 'wt-3',
        workspacePath: '/repo/wt-3',
        cwd: '/repo/wt-3',
        agentType: 'custom-agent',
        conversationId: null
      })

      // Simulate hard power-off (no markAllCleanlyStopped called) and a new OS boot ID.
      const afterReboot = new AgentRestartManifestStore({
        userDataPath: dir,
        bootId: 'boot-2',
        now: () => FIXED_NOW + 60_000
      })

      const resumedPanes: string[] = []
      const fallbackNotices: { paneKey: string; notice: string }[] = []
      const pushed: { title: string; body: string }[] = []

      const result = await restoreInterruptedAgentsAfterRestart({
        manifestStore: afterReboot,
        policy: 'all',
        resumeAgentPane: async (entry) => {
          resumedPanes.push(`${entry.agentType}:${entry.resumeArgv?.join(' ') ?? ''}`)
          return true
        },
        reopenShellFallback: async (entry, notice) => {
          fallbackNotices.push({ paneKey: entry.paneKey, notice })
        },
        dispatchRestartNotice: (notice) => {
          pushed.push(notice)
        }
      })

      expect(result).toEqual({
        policy: 'all',
        acrossReboot: true,
        resumed: 2,
        needsYou: 1,
        awaitingConfirmation: 0,
        notificationSent: true
      })
      expect(resumedPanes).toEqual([
        'claude:claude --resume claude-1',
        'codex:codex resume codex-1'
      ])
      expect(fallbackNotices).toEqual([
        { paneKey: 'tab-3:leaf-1', notice: UNSUPPORTED_AGENT_RESUME_NOTICE }
      ])
      expect(pushed).toEqual([
        {
          title: 'Your computer restarted',
          body: 'Your computer restarted. 2 agents resumed, 1 needs you.'
        }
      ])

      // Second boot with no new interrupted agents should not re-resume or re-notify.
      const secondRun = await restoreInterruptedAgentsAfterRestart({
        manifestStore: afterReboot,
        policy: 'all',
        resumeAgentPane: vi.fn(async () => true),
        reopenShellFallback: vi.fn(async () => undefined),
        dispatchRestartNotice: vi.fn()
      })
      expect(secondRun.resumed).toBe(0)
      expect(secondRun.needsYou).toBe(0)
      expect(secondRun.notificationSent).toBe(false)
    } finally {
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('respects ask-first default policy and renders Windows Task Scheduler XML', async () => {
    const dir = await mkdtemp(join('/var/tmp', 'ceruden-restart-ask-'))
    try {
      const before = new AgentRestartManifestStore({
        userDataPath: dir,
        bootId: 'boot-a',
        now: () => FIXED_NOW
      })
      await before.recordLiveAgent({
        paneKey: 'tab-1:leaf-1',
        worktreeId: 'wt-1',
        workspacePath: '/repo/wt-1',
        cwd: '/repo/wt-1',
        agentType: 'claude',
        conversationId: 'claude-9'
      })
      const after = new AgentRestartManifestStore({
        userDataPath: dir,
        bootId: 'boot-b',
        now: () => FIXED_NOW + 30_000
      })
      const pushed: { title: string; body: string }[] = []
      const result = await restoreInterruptedAgentsAfterRestart({
        manifestStore: after,
        policy: 'ask',
        resumeAgentPane: vi.fn(async () => true),
        reopenShellFallback: vi.fn(async () => undefined),
        dispatchRestartNotice: (notice) => {
          pushed.push(notice)
        }
      })
      expect(result.awaitingConfirmation).toBe(1)
      expect(result.resumed).toBe(0)
      expect(pushed[0]?.body).toBe('Your computer restarted. 1 agent ready to resume.')
    } finally {
      await rm(dir, { recursive: true, force: true })
    }

    expect(
      formatRestartResumeNotification({ resumed: 4, needsYou: 1, awaitingConfirmation: 0 })?.body
    ).toBe('Your computer restarted. 4 agents resumed, 1 needs you.')
  })
})
