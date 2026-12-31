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
import TasksArtifactsDrawerPanel from './TasksArtifactsDrawerPanel'
import {
  TASK_CHECKPOINT_ORDER,
  botItemToPipelineTask,
  groupTasksByCheckpoint,
  triageThreadToPipelineTask,
  type PipelineTaskItem
} from './task-checkpoint-pipeline'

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
