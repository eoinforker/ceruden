import { defineFixture } from '../../component-fixtures/component-fixture'
import { stubBots } from '../../component-fixtures/fixture-bots'
import { useAppStore } from '@/store'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { getDefaultSettings } from '../../../../shared/ceruden-profiles/constants'
import * as agentExpansion from '../sidebar/workspace-card/activity/worktree-card-agents-expansion-state'
import { seedWorkspaces } from '../sidebar/worktree-card-slot-fixture-seeds'
import { setAnnotatePalettePosition } from '../browser-pane/annotate/palette/annotate-palette-position-store'
import { WorkbenchScene } from './fixtures/WorkbenchScene'
import {
  DESIGN_BOTS,
  NOW,
  REPO_RELAY,
  REPO_TOKENS,
  REPO_WEB,
  REPOS,
  WORKSPACES,
  worktreeList,
  type VariantId
} from './fixtures/workbench-workspaces'
import './studio-preview-themes.css'

function setupWorkbench(): void {
  setAnnotatePalettePosition({ x: 0.5, y: 0.96 })
  stubBots(DESIGN_BOTS, {
    critic: '5-lane design critique & hierarchy',
    tokens: 'W3C DTCG token & contrast checks',
    a11y: 'WCAG 2.2 AA/AAA accessibility audit'
  })
  seedWorkspaces(WORKSPACES, NOW)
  agentExpansion.seedWorktreeAgentExpansionStateForTests('wt-checkout', {
    expandedLineageParents: new Set<string>(),
    expandedIdleChildGroups: new Set<string>(),
    compactRootListExpanded: true
  })
  agentExpansion.seedWorktreeAgentExpansionStateForTests('wt-handoff', {
    expandedLineageParents: new Set<string>(),
    expandedIdleChildGroups: new Set<string>(),
    compactRootListExpanded: true
  })
  useAppStore.setState({
    settings: {
      ...getDefaultSettings('/Users/preview'),
      experimentalAppRail: true,
      experimentalNewWorktreeCardStyle: true
    },
    activeView: 'terminal',
    activeWorktreeId: 'wt-checkout',
    sidebarBotsHeight: 142,
    folderWorkspaces: DESIGN_BOTS.map((owner) =>
      makeFolderWorkspace({
        id: owner.folderWorkspaceId,
        projectGroupId: 'bots',
        name: owner.name,
        folderPath: `/home/me/.ceruden/bots/${owner.folder}`
      })
    ),
    repos: REPOS,
    worktreesByRepo: {
      [REPO_WEB.id]: worktreeList.filter((w) => w.repoId === REPO_WEB.id),
      [REPO_TOKENS.id]: worktreeList.filter((w) => w.repoId === REPO_TOKENS.id),
      [REPO_RELAY.id]: worktreeList.filter((w) => w.repoId === REPO_RELAY.id)
    },
    groupBy: 'repo',
    sidebarBody: 'workspaces'
  })
  window.api.settings.set = async (updates) => {
    const current = useAppStore.getState().settings ?? getDefaultSettings('/Users/preview')
    return { ...current, ...updates }
  }
}

const settle = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 450)))
  })

function makeFixture(
  variant: VariantId,
  opts: { showMobile?: boolean; studioMode?: boolean } = {}
) {
  return defineFixture({
    width: 1280,
    setup: setupWorkbench,
    interact: settle,
    render: () => (
      <WorkbenchScene variant={variant} showMobile={opts.showMobile} studioMode={opts.studioMode} />
    )
  })
}

export const baselineDark = makeFixture('baseline-dark')
export const baselineLight = makeFixture('baseline-light')
export const daylight = makeFixture('daylight')
export const hazel = makeFixture('hazel')
export const split = makeFixture('split')
export const north = makeFixture('north')
export const heroHazelMobile = makeFixture('hazel', { showMobile: true })
export const heroDaylightMobile = makeFixture('daylight', { showMobile: true })
export const studioDaylight = makeFixture('daylight', { studioMode: true })
export const studioHazel = makeFixture('hazel', { studioMode: true })
export const studioSplit = makeFixture('split', { studioMode: true })
