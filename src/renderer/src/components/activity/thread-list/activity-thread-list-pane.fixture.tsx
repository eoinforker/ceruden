import { createRef } from 'react'
import { defineFixture } from '../../../component-fixtures/component-fixture'
import { STARTER_WORKSPACE_NAME } from '../../../../../shared/folder-workspaces/starter-workspace'
import type { AgentType } from '../../../../../shared/agent-status/contracts/agent-status-types'
import type { ActivityGroupBy } from '../../../../../shared/agent-status/presentation/agents-view-thread-filters'
import type { ActivityLiveAgentState, AgentPaneThread } from '../threads/activity-thread-types'
import {
  buildActivityThreadGroups,
  createActivityThreadSearchMatcher
} from './activity-thread-grouping'
import { ActivityThreadListPane } from './activity-thread-list-pane'

type Seed = {
  title: string
  project: string
  agent: AgentType
  minutesAgo: number
  state?: ActivityLiveAgentState
  says?: string
  unread?: boolean
}

const SEEDS: readonly Seed[] = [
  {
    title: 'Move the billing webhook to the new queue',
    project: 'acme-web',
    agent: 'claude',
    minutesAgo: 1,
    state: 'waiting',
    says: 'Should failed deliveries retry for one day or three?',
    unread: true
  },
  {
    title: 'Plan a week of dinners',
    project: 'Home',
    agent: 'codex',
    minutesAgo: 6,
    state: 'blocked',
    says: 'Allow reading recipes.md?'
  },
  {
    title: 'Speed up the search page',
    project: 'acme-web',
    agent: 'codex',
    minutesAgo: 2,
    state: 'working',
    says: 'pnpm test search'
  },
  {
    title: 'Write release notes',
    project: 'field-guide',
    agent: 'claude',
    minutesAgo: 9,
    state: 'monitoring',
    says: 'Watching the build'
  },
  {
    title: 'Fix the date picker on small screens',
    project: 'acme-web',
    agent: 'claude',
    minutesAgo: 24,
    says: 'The picker now fits at 320px.',
    unread: true
  },
  {
    title: 'Compare two broadband quotes',
    project: 'Home',
    agent: 'claude',
    minutesAgo: 90,
    says: 'The second quote is cheaper after year one.'
  },
  {
    title: 'Tidy the onboarding copy',
    project: 'field-guide',
    agent: 'codex',
    minutesAgo: 300,
    says: 'Shortened four steps.'
  }
]

function thread(seed: Seed, index: number): AgentPaneThread {
  const id = `list-fixture-${index}`
  return {
    paneKey: id,
    paneTitle: seed.title,
    worktree: {
      id,
      repoId: seed.project,
      path: `/projects/${seed.project}`,
      head: '',
      branch: '',
      isBare: false,
      isMainWorktree: true,
      displayName: seed.project === 'Home' ? STARTER_WORKSPACE_NAME : `${seed.project} main`,
      comment: '',
      linkedIssue: null,
      linkedPR: null,
      linkedLinearIssue: null,
      isArchived: false,
      isUnread: false,
      isPinned: false,
      sortOrder: 0,
      lastActivityAt: 0
    },
    repo: {
      id: seed.project,
      path: `/projects/${seed.project}`,
      displayName: seed.project,
      badgeColor: 'var(--muted-foreground)',
      addedAt: 0
    },
    tab: {
      id,
      ptyId: null,
      worktreeId: id,
      title: seed.title,
      customTitle: null,
      color: null,
      sortOrder: 0,
      createdAt: 0
    },
    agentType: seed.agent,
    currentAgentState: seed.state ?? null,
    currentAgentEntry: null,
    responsePreview: seed.says ?? '',
    latestTimestamp: Date.now() - seed.minutesAgo * 60_000,
    latestEvent: null,
    events: [],
    unread: seed.unread === true
  }
}

const noAction = (): void => {}

function ThreadList({ groupBy, query = '' }: { groupBy: ActivityGroupBy; query?: string }) {
  const shown = SEEDS.map(thread).filter(createActivityThreadSearchMatcher(query))
  return (
    <div className="flex h-[640px] flex-col bg-worktree-sidebar text-foreground">
      <ActivityThreadListPane
        activityFilterInputRef={createRef()}
        query={query}
        onQueryChange={noAction}
        groupBy={groupBy}
        onGroupByChange={noAction}
        readFilter="all"
        onReadFilterChange={noAction}
        compactMode
        hasUnreadThreads
        onCompactModeChange={noAction}
        visibleThreadGroups={buildActivityThreadGroups(shown, groupBy)}
        visibleThreadCount={shown.length}
        selectedPaneKey="list-fixture-2"
        onSelectThread={noAction}
        onJumpToWorkspace={noAction}
        onMarkThreadRead={noAction}
        onMarkThreadUnread={noAction}
        onMarkThreadsRead={noAction}
        onMarkThreadsUnread={noAction}
        canJumpToWorkspace={() => true}
        showFilterControls={false}
        showOptionsMenu={false}
        showInlineActions={false}
      />
    </div>
  )
}

function listFixture(width: number, props: Parameters<typeof ThreadList>[0], open = false) {
  return defineFixture({
    width,
    render: () => <ThreadList {...props} />,
    interact: async (frame) => {
      if (!open) {
        return
      }
      const headings = frame.querySelectorAll<HTMLElement>('[role="button"][aria-expanded]')
      Array.from(headings).at(-1)?.click()
      await new Promise((resolve) => setTimeout(resolve, 200))
    }
  })
}

export const byStatus320 = listFixture(320, { groupBy: 'status' })
export const byStatus390 = listFixture(390, { groupBy: 'status' })
export const byStatus720 = listFixture(720, { groupBy: 'status' })
export const doneOpen320 = listFixture(320, { groupBy: 'status' }, true)
export const searching320 = listFixture(320, { groupBy: 'status', query: 'picker' })
export const byProject320 = listFixture(320, { groupBy: 'project' })
