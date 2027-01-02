// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { BotItem } from '../../../../../shared/bots/bot-items'
import { setWebTeamInviteSession } from '@/web/pairing/web-team-invite-session'
import {
  readNativeChatCitations,
  registerActiveNativeChatComposerScope,
  resetNativeChatCitationsForTests
} from '@/components/native-chat/composer/cite/native-chat-cite-store'
import type { VisualArtifactItem } from '@/components/artifacts/visual-artifact-model'
import { buildLocalWorkspaceArtifacts } from '@/components/artifacts/generated-artifact-store'
import type { DashboardSnapshot } from '../../../../../shared/agent-status/presentation/dashboard-snapshot'
import TasksArtifactsDrawerPanel from './TasksArtifactsDrawerPanel'
import {
  TASK_CHECKPOINT_ORDER,
  botItemToPipelineTask,
  groupTasksByCheckpoint,
  triageThreadToPipelineTask,
  type PipelineTaskItem
} from './task-checkpoint-pipeline'
import {
  parseDirtyCountsSignature,
  projectDashboardSnapshotToPipelineTasks,
  serializeDirtyCountsByWorktree
} from './live-workspace-tasks'

const FIXED_NOW_MS = Date.parse('2026-12-30T07:00:00Z')

function makeBotItem(
  overrides: Partial<BotItem> & Pick<BotItem, 'uid' | 'title' | 'status'>
): BotItem {
  return {
    number: 1,
    owner: { botId: 'bot-1', name: 'Release Bot' },
    description: null,
    doneMeans: null,
    chat: { id: 'chat-1', kind: 'home', title: null },
    madeBy: null,
    question: null,
    closeNote: null,
    wait: null,
    links: [],
    version: 1,
    lastEventId: 'e1',
    othersLastEventId: 'e1',
    snoozedUntil: null,
    lastActivityAt: FIXED_NOW_MS - 60_000,
    createdAt: FIXED_NOW_MS - 120_000,
    updatedAt: FIXED_NOW_MS - 60_000,
    closedAt: null,
    ...overrides
  }
}

const SAMPLE_TASKS: readonly PipelineTaskItem[] = [
  {
    id: 't-done',
    title: 'Publish release notes',
    checkpoint: 'done',
    projectName: 'Docs',
    projectKind: 'repo',
    updatedAt: FIXED_NOW_MS - 500_000
  },
  {
    id: 't-queued',
    title: 'Draft onboarding copy',
    checkpoint: 'queued',
    projectName: 'Growth Bot',
    projectKind: 'bot',
    updatedAt: FIXED_NOW_MS - 400_000
  },
  {
    id: 't-progress',
    title: 'Build visual gallery',
    checkpoint: 'in_progress',
    projectName: 'Ceruden App',
    projectKind: 'workspace',
    statusDetail: 'Running component tests',
    updatedAt: FIXED_NOW_MS - 300_000
  },
  {
    id: 't-verify',
    title: 'Check PR #58 preview',
    checkpoint: 'to_verify',
    projectName: 'Release Bot',
    projectKind: 'bot',
    statusDetail: 'PR #58 ready',
    updatedAt: FIXED_NOW_MS - 200_000
  },
  {
    id: 't-needs',
    title: 'Fix sync banner',
    checkpoint: 'needs_you',
    projectName: 'Ceruden App',
    projectKind: 'workspace',
    statusDetail: 'Needs approval on OAuth scope',
    updatedAt: FIXED_NOW_MS - 100_000
  }
]

const SAMPLE_ARTIFACTS: readonly VisualArtifactItem[] = [
  {
    id: 'a-1',
    slug: 'launch-checklist',
    title: 'Launch checklist',
    kind: 'markdown',
    updatedAt: '2026-12-30T06:55:00Z',
    shareUrl: 'https://ceruden.app/a/launch-checklist',
    previewText: '# Launch\nAll systems green.'
  }
]

beforeEach(() => {
  setWebTeamInviteSession(null)
  resetNativeChatCitationsForTests()
})

afterEach(() => {
  cleanup()
  setWebTeamInviteSession(null)
  resetNativeChatCitationsForTests()
})

describe('task-checkpoint-pipeline mapping & grouping', () => {
  it('maps BotItems and triage threads into plain-English checkpoints in exact pipeline order', () => {
    const mapped: PipelineTaskItem[] = [
      botItemToPipelineTask(
        makeBotItem({ uid: 'b-done', title: 'Shipped', status: 'done' }),
        'Bot'
      ),
      botItemToPipelineTask(
        makeBotItem({ uid: 'b-queued', title: 'Backlog item', status: 'planned' }),
        'Bot'
      ),
      botItemToPipelineTask(
        makeBotItem({ uid: 'b-work', title: 'Running build', status: 'working' }),
        'Bot'
      ),
      botItemToPipelineTask(
        makeBotItem({
          uid: 'b-verify',
          title: 'PR awaiting review',
          status: 'waiting',
          wait: { text: 'Waiting on reviewer', at: FIXED_NOW_MS - 50_000 }
        }),
        'Bot'
      ),
      botItemToPipelineTask(
        makeBotItem({
          uid: 'b-needs',
          title: 'Approve deploy',
          status: 'needs_you',
          question: {
            eventId: 'e2',
            text: 'Deploy to prod?',
            gist: 'Deploy to prod?',
            decisions: []
          }
        }),
        'Bot'
      ),
      triageThreadToPipelineTask(
        {
          id: 'thr-1',
          title: 'Pending approval thread',
          shelf: 'active',
          hasPendingApproval: true,
          updatedAt: FIXED_NOW_MS - 10_000
        },
        'Workspace'
      )
    ]

    const groups = groupTasksByCheckpoint(mapped)
    expect(groups.map((g) => g.checkpoint)).toEqual(TASK_CHECKPOINT_ORDER)
    expect(groups[0].items.map((item) => item.title)).toEqual([
      'Pending approval thread',
      'Approve deploy'
    ])
    expect(groups[1].items.map((item) => item.title)).toEqual(['PR awaiting review'])
    expect(groups[2].items.map((item) => item.title)).toEqual(['Running build'])
    expect(groups[3].items.map((item) => item.title)).toEqual(['Backlog item'])
    expect(groups[4].items.map((item) => item.title)).toEqual(['Shipped'])
  })

  it('projects live dashboard agents and dirty workspaces into human checkpoints', () => {
    const dirtySig = serializeDirtyCountsByWorktree({
      'wt-verify': [{ path: 'a.ts', status: 'modified', area: 'unstaged' }],
      'wt-orphan': [
        { path: 'b.ts', status: 'added', area: 'staged' },
        { path: 'c.ts', status: 'modified', area: 'unstaged' }
      ],
      'wt-clean': []
    })
    const dirtyMap = parseDirtyCountsSignature(dirtySig)
    expect(dirtyMap.get('wt-verify')).toBe(1)
    expect(dirtyMap.get('wt-orphan')).toBe(2)
    expect(dirtyMap.has('wt-clean')).toBe(false)

    const snapshot: DashboardSnapshot = {
      generatedAt: FIXED_NOW_MS,
      cards: [
        {
          paneKey: 'p-attn',
          ptyId: null,
          agentType: 'claude',
          bucket: 'attention',
          dotState: 'waiting',
          task: 'Needs approval',
          repoId: 'r1',
          worktreeId: 'wt-attn',
          tabId: 't1',
          leafId: null,
          repoName: 'ceruden',
          worktreeName: 'feat/auth',
          startedAt: FIXED_NOW_MS - 5_000,
          finishedAt: null,
          stateChangedAt: FIXED_NOW_MS - 2_000,
          unseen: true,
          askSummary: 'Approve write to .env'
        },
        {
          paneKey: 'p-verify',
          ptyId: null,
          agentType: 'codex',
          bucket: 'done',
          dotState: 'done',
          task: 'Refactor diff header',
          repoId: 'r1',
          worktreeId: 'wt-verify',
          tabId: 't2',
          leafId: null,
          repoName: 'ceruden',
          worktreeName: 'fix/diff',
          startedAt: FIXED_NOW_MS - 10_000,
          finishedAt: FIXED_NOW_MS - 4_000,
          stateChangedAt: FIXED_NOW_MS - 4_000,
          unseen: true
        },
        {
          paneKey: 'p-work',
          ptyId: null,
          agentType: 'claude',
          bucket: 'working',
          dotState: 'working',
          task: 'Running tests',
          repoId: 'r1',
          worktreeId: 'wt-work',
          tabId: 't3',
          leafId: null,
          repoName: 'ceruden',
          worktreeName: 'feat/live',
          startedAt: FIXED_NOW_MS - 8_000,
          finishedAt: null,
          stateChangedAt: FIXED_NOW_MS - 8_000,
          unseen: false
        },
        {
          paneKey: 'p-done',
          ptyId: null,
          agentType: 'gemini',
          bucket: 'done',
          dotState: 'done',
          task: 'Fix version constraint',
          repoId: 'r1',
          worktreeId: 'wt-clean',
          tabId: 't4',
          leafId: null,
          repoName: 'ceruden',
          worktreeName: 'main',
          startedAt: FIXED_NOW_MS - 20_000,
          finishedAt: FIXED_NOW_MS - 15_000,
          stateChangedAt: FIXED_NOW_MS - 15_000,
          unseen: false
        }
      ],
      workspaces: [
        {
          repoId: 'r1',
          worktreeId: 'wt-orphan',
          repoName: 'ceruden',
          worktreeName: 'docs/polish',
          hostKind: 'local',
          executionHostId: 'local',
          workspaceKind: 'worktree'
        }
      ]
    }

    const projected = projectDashboardSnapshotToPipelineTasks(snapshot, dirtyMap)
    const byId = new Map(projected.map((item) => [item.id, item]))
    expect(byId.get('agent:p-attn')?.checkpoint).toBe('needs_you')
    expect(byId.get('agent:p-verify')?.checkpoint).toBe('to_verify')
    expect(byId.get('agent:p-work')?.checkpoint).toBe('in_progress')
    expect(byId.get('agent:p-done')?.checkpoint).toBe('done')
    expect(byId.get('workspace-diff:wt-orphan')?.checkpoint).toBe('to_verify')
  })

  it('projects local working-tree diffs and previewable open files as local artifacts', () => {
    const localEntries = buildLocalWorkspaceArtifacts({
      activeWorktreeId: 'wt-1',
      activeWorkspaceName: 'feat/drawer',
      activeGitEntries: [
        { path: 'src/app.tsx', status: 'modified', area: 'unstaged' },
        { path: 'docs/guide.md', status: 'added', area: 'staged' }
      ],
      openFiles: [
        {
          id: 'file-md',
          filePath: '/repo/docs/guide.md',
          relativePath: 'docs/guide.md',
          worktreeId: 'wt-1',
          language: 'markdown',
          isDirty: false,
          mode: 'markdown-preview'
        },
        {
          id: 'file-ts',
          filePath: '/repo/src/index.ts',
          relativePath: 'src/index.ts',
          worktreeId: 'wt-1',
          language: 'typescript',
          isDirty: false,
          mode: 'edit'
        }
      ],
      nowIso: '2026-12-30T07:00:00Z'
    })

    expect(localEntries.map((entry) => entry.item.kind)).toEqual(['diff', 'markdown'])
    expect(localEntries[0].action).toEqual({
      kind: 'open-diff',
      worktreeId: 'wt-1',
      worktreePath: undefined
    })
    expect(localEntries[1].action).toEqual({
      kind: 'open-file',
      fileId: 'file-md',
      worktreeId: 'wt-1'
    })
  })
})

describe('TasksArtifactsDrawerPanel', () => {
  it('renders Tasks in plain-English checkpoint order, supports Open & Cite, and switches to Artifacts tab', () => {
    registerActiveNativeChatComposerScope('drawer-scope')
    const onOpenNeeds = vi.fn()
    const tasksWithOpen = SAMPLE_TASKS.map((task) =>
      task.id === 't-needs' ? { ...task, onOpen: onOpenNeeds } : task
    )

    const { container } = render(
      <TasksArtifactsDrawerPanel
        isVisible
        tasks={tasksWithOpen}
        artifacts={SAMPLE_ARTIFACTS}
        nowMs={FIXED_NOW_MS}
      />
    )

    // Pipeline order in DOM: Needs You -> To Verify -> In Progress -> Queued -> Done
    const sections = Array.from(container.querySelectorAll('[data-checkpoint-section]')).map((el) =>
      el.getAttribute('data-checkpoint-section')
    )
    expect(sections).toEqual(['needs_you', 'to_verify', 'in_progress', 'queued', 'done'])

    // Grouped cards omit redundant per-card checkpoint pills
    expect(container.querySelector('[data-task-status-pill]')).toBeNull()

    // WAI-ARIA tablist wiring & keyboard navigation
    const tasksTab = screen.getByRole('tab', { name: 'Tasks' })
    const artifactsTab = screen.getByRole('tab', { name: 'Artifacts' })
    const panel = screen.getByRole('tabpanel')
    expect(tasksTab.getAttribute('aria-controls')).toBe(panel.id)
    expect(panel.getAttribute('aria-labelledby')).toBe(tasksTab.id)

    fireEvent.keyDown(tasksTab, { key: 'ArrowRight' })
    expect(artifactsTab.getAttribute('aria-selected')).toBe('true')
    fireEvent.keyDown(artifactsTab, { key: 'Home' })
    expect(tasksTab.getAttribute('aria-selected')).toBe('true')

    // Filtering to zero results offers an interactive Clear filter button
    const searchInput = screen.getByRole('searchbox', { name: 'Filter tasks' })
    fireEvent.change(searchInput, { target: { value: 'nonexistent-xyz' } })
    fireEvent.click(screen.getByRole('button', { name: 'Clear filter' }))
    expect(searchInput).toHaveProperty('value', '')

    // 1-click Open
    fireEvent.click(screen.getByRole('button', { name: 'Open Fix sync banner' }))
    expect(onOpenNeeds).toHaveBeenCalledTimes(1)

    // 1-click Cite inserts Task chip into composer store
    fireEvent.click(screen.getByRole('button', { name: 'Cite Fix sync banner' }))
    expect(readNativeChatCitations('drawer-scope')).toEqual([
      expect.objectContaining({
        id: 'task:t-needs',
        kind: 'task',
        title: 'Fix sync banner',
        status: 'Needs You'
      })
    ])

    // Switch to Artifacts tab and open inline preview
    fireEvent.click(screen.getByRole('tab', { name: 'Artifacts' }))
    expect(screen.getByText('Launch checklist')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Preview Launch checklist' }))
    expect(
      container.querySelector('[data-drawer-artifact-preview="launch-checklist"]')
    ).toBeTruthy()

    // Back to gallery
    fireEvent.click(screen.getByRole('button', { name: 'Gallery' }))
    expect(container.querySelector('[data-visual-artifacts-grid]')).toBeTruthy()
  })

  it('hides Cite buttons across Tasks and Artifacts when in a viewer read-only team invite session', () => {
    setWebTeamInviteSession({
      botId: 'bot-1',
      role: 'viewer',
      memberId: 'mem-1',
      inviteId: 'inv-1',
      displayName: 'Viewer'
    })

    render(
      <TasksArtifactsDrawerPanel
        isVisible
        tasks={SAMPLE_TASKS}
        artifacts={SAMPLE_ARTIFACTS}
        nowMs={FIXED_NOW_MS}
      />
    )

    expect(screen.queryByRole('button', { name: /Cite / })).toBeNull()
    fireEvent.click(screen.getByRole('tab', { name: 'Artifacts' }))
    expect(screen.queryByRole('button', { name: /Cite / })).toBeNull()
  })
})
