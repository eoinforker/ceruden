import { defineFixture } from '../../../component-fixtures/component-fixture'
import type { VisualArtifactItem } from '@/components/artifacts/visual-artifact-model'
import TasksArtifactsDrawerPanel from './TasksArtifactsDrawerPanel'
import type { PipelineTaskItem } from './task-checkpoint-pipeline'

const FIXED_NOW_MS = Date.parse('2026-12-30T07:00:00Z')

const LIVE_PIPELINE_TASKS: readonly PipelineTaskItem[] = [
  {
    id: 'agent:pane-1',
    title: 'Approve OAuth redirect URI change',
    checkpoint: 'needs_you',
    projectName: 'ceruden · feat/auth-refresh',
    projectKind: 'repo',
    statusDetail: 'Approve tool call: git push --force-with-lease',
    updatedAt: FIXED_NOW_MS - 30_000
  },
  {
    id: 'agent:pane-2',
    title: 'Migrate diff header to semantic tokens',
    checkpoint: 'to_verify',
    projectName: 'ceruden · fix/diff-tokens',
    projectKind: 'repo',
    statusDetail: 'PR #418 · 3 uncommitted files · Ready to inspect',
    updatedAt: FIXED_NOW_MS - 120_000
  },
  {
    id: 'workspace-diff:wt-3',
    title: 'docs/onboarding-copy',
    checkpoint: 'to_verify',
    projectName: 'ceruden',
    projectKind: 'workspace',
    statusDetail: '2 uncommitted files · Ready to inspect',
    updatedAt: FIXED_NOW_MS - 180_000
  },
  {
    id: 'agent:pane-4',
    title: 'Wire live workspace tasks into drawer',
    checkpoint: 'in_progress',
    projectName: 'ceruden · feat/live-drawer',
    projectKind: 'repo',
    statusDetail: 'Running pnpm tc:web & ratchet checks…',
    updatedAt: FIXED_NOW_MS - 240_000
  },
  {
    id: 'agent:pane-5',
    title: 'Fix agent-board plugin min version',
    checkpoint: 'done',
    projectName: 'ceruden · main',
    projectKind: 'repo',
    statusDetail: 'Updated ceruden engine constraint to >=1.4.231',
    updatedAt: FIXED_NOW_MS - 600_000
  }
]

const LOCAL_ARTIFACTS: readonly VisualArtifactItem[] = [
  {
    id: 'local:diff:wt-1',
    slug: 'local-diff:wt-1',
    title: 'Working tree diff',
    kind: 'diff',
    updatedAt: '2026-12-30T06:58:00Z',
    fileName: '4 changed files',
    previewText:
      '4 changed files\n\nM  src/renderer/src/components/sidebar/index.tsx\nM  src/renderer/src/components/editor/diff/sections/DiffSectionHeader.tsx\nA  src/renderer/src/components/right-sidebar/tasks-artifacts/live-workspace-tasks.ts'
  },
  {
    id: 'local:file:f-1',
    slug: 'local-file:f-1',
    title: 'release-notes.md',
    kind: 'markdown',
    updatedAt: '2026-12-30T06:55:00Z',
    fileName: 'docs/release-notes.md',
    previewText: '# v1.4.231\n- Live Tasks & Artifacts drawer\n- Mission Control promoted'
  },
  {
    id: 'local:file:f-2',
    slug: 'local-file:f-2',
    title: 'architecture-map.svg',
    kind: 'svg',
    updatedAt: '2026-12-30T06:50:00Z',
    fileName: 'docs/architecture-map.svg',
    inlineSvg:
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 96"><rect x="10" y="18" width="52" height="32" rx="6" fill="none" stroke="currentColor" stroke-width="2"/><rect x="118" y="18" width="52" height="32" rx="6" fill="none" stroke="currentColor" stroke-width="2"/><line x1="62" y1="34" x2="118" y2="34" stroke="currentColor" stroke-width="2"/></svg>'
  }
]

export const tasksLivePipeline = defineFixture({
  width: 340,
  render: () => (
    <div className="flex h-[640px] w-[340px] flex-col border border-border">
      <TasksArtifactsDrawerPanel
        isVisible
        initialTab="tasks"
        tasks={LIVE_PIPELINE_TASKS}
        artifacts={LOCAL_ARTIFACTS}
        nowMs={FIXED_NOW_MS}
      />
    </div>
  )
})

export const artifactsLocalGallery = defineFixture({
  width: 340,
  render: () => (
    <div className="flex h-[640px] w-[340px] flex-col border border-border">
      <TasksArtifactsDrawerPanel
        isVisible
        initialTab="artifacts"
        tasks={LIVE_PIPELINE_TASKS}
        artifacts={LOCAL_ARTIFACTS}
        nowMs={FIXED_NOW_MS}
      />
    </div>
  )
})

export const tasksEmptyState = defineFixture({
  width: 340,
  render: () => (
    <div className="flex h-[420px] w-[340px] flex-col border border-border">
      <TasksArtifactsDrawerPanel
        isVisible
        initialTab="tasks"
        tasks={[]}
        artifacts={[]}
        nowMs={FIXED_NOW_MS}
      />
    </div>
  )
})
