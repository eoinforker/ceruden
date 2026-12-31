import type React from 'react'
import { useState } from 'react'
import { defineFixture } from '../../component-fixtures/component-fixture'
import { stubBots } from '../../component-fixtures/fixture-bots'
import { useAppStore } from '@/store'
import { makeFolderWorkspace } from '@/store/folder-workspaces/folder-workspace.test-fixture'
import { getDefaultSettings } from '../../../../shared/ceruden-profiles/constants'
import { AppRail } from '../app-rail/AppRail'
import { SidebarBotsSection } from '../bots/SidebarBotsSection'
import { ConfirmationDialogProvider } from '../dismiss/confirmation/confirmation-dialog'
import { ArtifactRegionCommentOverlay } from '../artifacts/ArtifactRegionCommentOverlay'
import type { ArtifactRegionComment } from '../artifacts/artifact-region-comments'
import { InlineGenUiCard } from '../artifacts/InlineGenUiCard'
import { CerudenAgentHubDrawer } from '../native-chat/ceruden-hud/CerudenAgentHubDrawer'
import { CerudenAdvisorNoteCard } from '../native-chat/ceruden-hud/CerudenAdvisorNoteCard'
import { CerudenCodemodAcceptCard } from '../native-chat/ceruden-hud/CerudenCodemodAcceptCard'
import { CerudenPlanVerifyBar } from '../native-chat/ceruden-hud/CerudenPlanVerifyBar'
import { CerudenTtsrBadge } from '../native-chat/ceruden-hud/CerudenTtsrBadge'
import type {
  CerudenAdvisorNote,
  CerudenStagedCodemod,
  CerudenSubagentNode,
  CerudenTtsrRule
} from '../native-chat/ceruden-hud/ceruden-hud-types'
import { CerudenMultiModelFanout } from '../ceruden-triage/CerudenMultiModelFanout'
import { DesignBoard } from './design/DesignBoard'
import { CerudenMark } from './CerudenMark'
import { DESIGN_BOTS, noop, REPO_WEB, REPOS, worktreeList } from './fixtures/workbench-workspaces'
import './studio-preview-themes.css'

function setupShell(): void {
  stubBots(DESIGN_BOTS, {
    critic: '5-lane design critique & hierarchy',
    tokens: 'W3C DTCG token & contrast checks',
    a11y: 'WCAG 2.2 AA/AAA accessibility audit'
  })
  useAppStore.setState({
    settings: { ...getDefaultSettings('/Users/preview'), experimentalAppRail: true },
    activeView: 'terminal',
    activeWorktreeId: 'wt-checkout',
    sidebarBotsHeight: 148,
    folderWorkspaces: DESIGN_BOTS.map((owner) =>
      makeFolderWorkspace({
        id: owner.folderWorkspaceId,
        projectGroupId: 'bots',
        name: owner.name,
        folderPath: `/home/me/.ceruden/bots/${owner.folder}`
      })
    ),
    repos: REPOS,
    worktreesByRepo: { [REPO_WEB.id]: worktreeList.filter((w) => w.repoId === REPO_WEB.id) },
    groupBy: 'repo',
    sidebarBody: 'workspaces'
  })
}

function CerudenWindowShell({
  variant,
  tabTitle,
  children
}: {
  readonly variant: 'daylight' | 'hazel'
  readonly tabTitle: string
  readonly children: React.ReactNode
}): React.JSX.Element {
  const isLight = variant === 'daylight'
  return (
    <ConfirmationDialogProvider>
      <div
        data-ceruden-preview={variant}
        data-ceruden-themed="true"
        data-ceruden-fullbleed="true"
        data-stage-tone={variant}
        className={isLight ? 'ceruden-stage' : 'ceruden-stage dark'}
      >
        <div className="ceruden-stage-window">
          <div className="app-shell-frame ceruden-shell-root flex min-h-0 flex-1 flex-row overflow-hidden bg-worktree-sidebar text-worktree-sidebar-foreground">
            <div className="ceruden-transparent-rail flex w-[280px] shrink-0 flex-col">
              <div className="flex h-(--app-header-height) shrink-0 items-center gap-2 px-3">
                <span className="size-2.5 rounded-full bg-[#ff5f57]" />
                <span className="size-2.5 rounded-full bg-[#febc2e]" />
                <span className="size-2.5 rounded-full bg-[#28c840]" />
                <CerudenMark className="ml-1 size-4 text-worktree-sidebar-foreground" />
                <span className="text-xs font-semibold tracking-tight">Ceruden</span>
              </div>
              <div className="flex min-h-0 flex-1 flex-row overflow-hidden">
                <AppRail listVisible />
                <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-1 pb-2">
                  <div className="mb-1 shrink-0 border-b border-worktree-sidebar-border/80 pb-1">
                    <SidebarBotsSection onOpenBot={noop} />
                  </div>
                  <div className="px-2 pt-2 text-3xs font-medium tracking-wide text-muted-foreground uppercase">
                    Worktrees · Local Mac
                  </div>
                  <div className="mt-1.5 flex flex-col gap-1 px-1.5 text-2xs">
                    <div className="rounded-md bg-worktree-sidebar-accent px-2 py-1.5 font-medium text-worktree-sidebar-foreground">
                      eu-promo-checkout
                      <div className="text-3xs font-normal text-muted-foreground">
                        3 workers · AAA verified
                      </div>
                    </div>
                    <div className="rounded-md px-2 py-1.5 text-muted-foreground">
                      design-token-polish
                      <div className="text-3xs opacity-75">contrast review · 3m</div>
                    </div>
                    <div className="rounded-md px-2 py-1.5 text-muted-foreground">
                      ceruden-blank-canvas
                      <div className="text-3xs opacity-75">4 artboards · 12m</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            <div
              data-workspace-shell-content=""
              className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-background"
            >
              <div className="flex h-9 shrink-0 items-center justify-between border-b border-strip-border bg-tab-bar px-3 text-xs font-medium text-foreground">
                <span>{tabTitle}</span>
                <span className="font-mono text-3xs text-muted-foreground">
                  {isLight ? 'Daylight · AAA' : 'Hazel · AAA'}
                </span>
              </div>
              <div className="min-h-0 flex-1 overflow-hidden">{children}</div>
            </div>
          </div>
        </div>
      </div>
    </ConfirmationDialogProvider>
  )
}

const REGION_COMMENTS: readonly ArtifactRegionComment[] = [
  {
    id: 'pin-1',
    xPct: 11,
    yPct: 40,
    wPct: 58,
    hPct: 10,
    note: 'Tighten hero headline tracking to -0.03em and keep line height at 1.05.',
    status: 'open'
  },
  {
    id: 'pin-2',
    xPct: 11,
    yPct: 56,
    wPct: 38,
    hPct: 9,
    note: 'Verify primary button maintains 8.2:1 WCAG AAA contrast in Daylight and Hazel.',
    status: 'open'
  }
]

const GENUI_HTML = `<div style="font-family:var(--font-sans);padding:8px;display:grid;gap:10px;">
  <div style="display:flex;justify-content:space-between;align-items:center;">
    <strong style="font-size:13px;">Cerulean AAA Token Audit</strong>
    <span style="font-family:var(--font-mono);font-size:11px;padding:2px 8px;border-radius:999px;background:#0a6496;color:#F6F9FC;">8.25:1 AAA</span>
  </div>
  <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;">
    <div style="padding:10px;border-radius:10px;background:#0a6496;color:#F6F9FC;font-size:11px;"><strong>Primary</strong><div>#0a6496</div></div>
    <div style="padding:10px;border-radius:10px;background:#0C3554;color:#7CD0FF;font-size:11px;"><strong>Obsidian</strong><div>#7CD0FF</div></div>
    <div style="padding:10px;border-radius:10px;background:#F4F3EF;color:#16140F;border:1px solid #DDD8CE;font-size:11px;"><strong>Paper</strong><div>#F4F3EF</div></div>
  </div>
</div>`

function ArtifactsGenUiScene(): React.JSX.Element {
  const [comments, setComments] = useState<ArtifactRegionComment[]>([...REGION_COMMENTS])
  return (
    <CerudenWindowShell
      variant="daylight"
      tabTitle="Checkout_Desktop_1440.png · Review Artifacts & Inline GenUI"
    >
      <div className="grid h-full grid-cols-[1.12fr_0.88fr] gap-4 overflow-hidden p-4">
        <div className="relative overflow-hidden rounded-xl border border-border bg-muted/30">
          <div className="flex h-full flex-col justify-center bg-[#f4f3ef] p-7 text-[#16140f]">
            <div className="rounded-2xl border border-[#dfdad0] bg-white p-6 shadow-sm">
              <div className="font-mono text-[10px] tracking-[0.12em] text-[#6d685e] uppercase">
                ACME CHECKOUT · EU PROMO
              </div>
              <div className="mt-1.5 text-xl font-semibold tracking-tight">
                Shipping &amp; VAT summary
              </div>
              <p className="mt-1.5 text-xs text-[#5d584f]">
                Promo EU20 applies after 19% regional VAT. Verified across 1440, 820, and 390px.
              </p>
              <div className="mt-5 flex items-center gap-2.5">
                <span className="rounded-full bg-[#0a6496] px-4 py-2 text-xs font-medium text-[#F6F9FC]">
                  Continue to payment
                </span>
                <span className="rounded-full border border-[#d6d1c7] px-3.5 py-2 text-xs text-[#3b3730]">
                  Compare plans
                </span>
              </div>
            </div>
          </div>
          <ArtifactRegionCommentOverlay
            active
            comments={comments}
            onChange={setComments}
            artifactTitle="Checkout_Desktop_1440.png"
            artifactKind="screenshot"
            onSendToAgent={noop}
          />
        </div>
        <div className="flex min-h-0 flex-col gap-3 overflow-hidden">
          <InlineGenUiCard
            title="Live WCAG AAA Token Inspector"
            subtitle="Sandboxed turn widget · Zero external network"
            html={GENUI_HTML}
            height={176}
          />
          <div className="rounded-xl border border-border bg-card p-3.5 text-xs text-muted-foreground">
            <div className="font-medium text-foreground">2 open region pins queued for agent</div>
            <p className="mt-1 leading-relaxed">
              Bounding-box coordinates serialize into a single structured prompt with file path and
              viewport metadata.
            </p>
          </div>
        </div>
      </div>
    </CerudenWindowShell>
  )
}

const HUB_AGENTS: readonly CerudenSubagentNode[] = [
  {
    id: 'root',
    role: 'Coordinator',
    model: 'opus-4.6',
    runtime: 'omp',
    worktreeBranch: 'feat/checkout-aaa',
    status: 'running',
    inputTokens: 42_100,
    outputTokens: 6_840,
    transcriptPreview: 'Merging verified CSS tokens and awaiting ast_edit codemod acceptance.'
  },
  {
    id: 'w1',
    parentId: 'root',
    role: 'Studio Contrast Audit',
    model: 'gemini-3-pro',
    runtime: 'antigravity',
    worktreeBranch: 'wt/contrast-aaa',
    status: 'completed',
    inputTokens: 18_400,
    outputTokens: 2_310,
    transcriptPreview: 'Verified 1440 / 820 / 390 viewports: 0 clipped, 0 overlap, AAA 8.25:1.'
  },
  {
    id: 'w2',
    parentId: 'root',
    role: 'AST Focus-Ring Codemod',
    model: 'gpt-5.4-codex',
    runtime: 'codex',
    worktreeBranch: 'wt/focus-rings',
    status: 'waiting',
    inputTokens: 15_200,
    outputTokens: 1_920,
    transcriptPreview: 'Staged 6 replacements across button primitives — ready for Accept.'
  }
]

const ADVISOR_NOTE: CerudenAdvisorNote = {
  id: 'adv-1',
  severity: 'concern',
  advisorModel: 'gemini-3-pro (advisor)',
  title: 'Preserve keyboard focus visibility on Hazel dark tiles',
  message:
    'Ensure focus-visible ring uses --ring (#7CD0FF) with 2px offset so keyboard navigation clears 3:1 non-text contrast.',
  filePath: 'src/renderer/src/components/ui/button.tsx',
  line: 42
}

const CODEMOD: CerudenStagedCodemod = {
  id: 'cm-1',
  summary: 'Upgrade focus-visible rings to Cerulean AAA token across 6 components',
  rulePattern: 'focus-visible:outline-none -> focus-visible:ring-2 focus-visible:ring-ring',
  totalReplacements: 6,
  files: [
    {
      filePath: 'src/renderer/src/components/ui/button.tsx',
      replacements: 3,
      beforeSnippet: 'className="focus-visible:outline-none"',
      afterSnippet:
        'className="focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"'
    }
  ]
}

const TTSR_RULES: readonly CerudenTtsrRule[] = [
  {
    id: 'r1',
    name: 'No hardcoded hex in components',
    pattern: '#[0-9a-f]{6}',
    enabled: true,
    triggerCount: 1
  },
  {
    id: 'r2',
    name: 'Require 390px mobile verify',
    pattern: 'viewport:390',
    enabled: true,
    triggerCount: 0
  }
]

function HarnessHudScene(): React.JSX.Element {
  return (
    <CerudenWindowShell
      variant="hazel"
      tabTitle="omp Harness HUD · Agent Hub, Advisor & Multi-Model Fan-Out"
    >
      <div className="flex h-full flex-col gap-2.5 overflow-hidden p-3.5">
        <div className="flex items-center justify-between gap-2">
          <CerudenPlanVerifyBar
            className="flex-1"
            steps={[
              { id: 'plan', label: 'Plan', status: 'completed' },
              { id: 'edit', label: 'AST Edit', status: 'completed' },
              { id: 'verify', label: '1440/820/390 Verify', status: 'active' },
              { id: 'done', label: 'Open PR', status: 'pending' }
            ]}
            symbolChips={[
              {
                id: 's1',
                symbol: 'CheckoutCard',
                filePath: 'src/components/CheckoutCard.tsx',
                line: 42
              }
            ]}
          />
          <CerudenTtsrBadge rules={TTSR_RULES} />
        </div>
        <div className="grid min-h-0 flex-1 grid-cols-[1.05fr_0.95fr] gap-3 overflow-hidden">
          <div className="flex min-h-0 flex-col gap-2.5 overflow-hidden">
            <CerudenAgentHubDrawer agents={HUB_AGENTS} defaultOpen onSteer={noop} />
            <CerudenMultiModelFanout
              defaultSelectedIds={['claude', 'codex', 'gemini']}
              prompt="Refactor checkout shipping card to AAA Cerulean tokens"
            />
          </div>
          <div className="flex min-h-0 flex-col gap-2.5 overflow-hidden">
            <CerudenAdvisorNoteCard note={ADVISOR_NOTE} onAccept={noop} onDismiss={noop} />
            <CerudenCodemodAcceptCard codemod={CODEMOD} onAccept={noop} onReject={noop} />
          </div>
        </div>
      </div>
    </CerudenWindowShell>
  )
}

const settle = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 450)))
  })

export const designBoardWindow = defineFixture({
  width: 1280,
  setup: setupShell,
  interact: settle,
  render: () => (
    <CerudenWindowShell variant="daylight" tabTitle="Design">
      <DesignBoard readPageColors={null} onClose={() => {}} />
    </CerudenWindowShell>
  )
})

export const artifactsGenuiWindow = defineFixture({
  width: 1280,
  setup: setupShell,
  interact: settle,
  render: () => <ArtifactsGenUiScene />
})

export const harnessHudWindow = defineFixture({
  width: 1280,
  setup: setupShell,
  interact: settle,
  render: () => <HarnessHudScene />
})
