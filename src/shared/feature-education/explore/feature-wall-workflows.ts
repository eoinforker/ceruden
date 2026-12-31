export const CERUDEN_DOCS_URL =
  'https://github.com/eoinforker/ceruden/blob/main/docs/architecture.md'

export type FeatureWallWorkflowId =
  | 'tasks'
  | 'workspaces'
  | 'agents-orchestration'
  | 'workbench'
  | 'review'

export type FeatureWallWorkflow = {
  id: FeatureWallWorkflowId
  title: string
  meta: string
  lede: string
  /** Kept only because usage counts already use these ids. */
  primaryTileId: 'tile-01' | 'tile-02' | 'tile-03' | 'tile-04' | 'tile-08'
  docsUrl: string
}

export const FEATURE_WALL_WORKFLOWS: readonly FeatureWallWorkflow[] = [
  {
    id: 'workspaces',
    title: 'Workspaces',
    meta: 'Isolated work · Context kept together',
    lede: 'Ceruden splits each task into an isolated workspace so agents can run in parallel.',
    primaryTileId: 'tile-01',
    docsUrl: `${CERUDEN_DOCS_URL}#quick-start`
  },
  {
    id: 'tasks',
    title: 'Tasks',
    meta: 'GitHub · Linear',
    lede: 'Start work directly from GitHub or Linear.',
    primaryTileId: 'tile-03',
    docsUrl: `${CERUDEN_DOCS_URL}#what-shipped-in-phase-2`
  },
  {
    id: 'agents-orchestration',
    title: 'Agents',
    meta: 'Agents · Usage · Ceruden CLI',
    lede: 'Run several agents at once, track their progress, and let automation drive Ceruden when it helps.',
    primaryTileId: 'tile-04',
    docsUrl: CERUDEN_DOCS_URL
  },
  {
    id: 'workbench',
    title: 'Workbench',
    meta: 'Terminal · Editor · Browser · Files',
    lede: 'Bring your terminal setup into Ceruden, then split panes to keep servers, tests, logs, and agents running side by side.',
    primaryTileId: 'tile-02',
    docsUrl: `${CERUDEN_DOCS_URL}#what-shipped-in-phase-1`
  },
  {
    id: 'review',
    title: 'Code Review',
    meta: 'Diffs · Comments · PRs',
    lede: 'Review what changed, leave focused feedback, and send it back to the agent.',
    primaryTileId: 'tile-08',
    docsUrl: `${CERUDEN_DOCS_URL}#what-shipped-in-wave-3`
  }
] as const

export const FEATURE_WALL_WORKFLOW_IDS = FEATURE_WALL_WORKFLOWS.map(
  (w) => w.id
) as readonly FeatureWallWorkflowId[]

export const DEFAULT_FEATURE_WALL_WORKFLOW_ID: FeatureWallWorkflowId = 'workspaces'
