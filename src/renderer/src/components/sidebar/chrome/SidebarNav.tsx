import React from 'react'
import { Search } from 'lucide-react'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useShortcutKeyComboDetails } from '@/lib/keyboard/useShortcutLabel'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { SetupGuideSidebarEntry } from '../../setup-guide/SetupGuideSidebarEntry'
import { SIDEBAR_NAV_DIMMED_ICON_CLASS_NAME } from './sidebar-nav-controls'
import { WorktreeJumpPalette } from '@/components/worktree-jump/worktree-jump-palette-preload'
import { useTranslate } from '@/i18n/use-translate'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import type { GlobalSettings } from '../../../../../shared/settings/global-settings-types'
import { useBotsEnabled } from '@/lib/bot-catalog'
import { useCurrentWindowProjectClaim } from '@/lib/workspace/ownership/window-ownership-client'
import { findProjectWindowRepo } from '@/lib/workspace/creation/project-window-create-target'
import { isStarterProject } from '@/lib/agent-session/launch/thread-place'
import { appStoreActions } from '@/store/actions'

export function shouldShowMobileButton(
  settings: Partial<Pick<GlobalSettings, 'showMobileButton'>> | null | undefined
): boolean {
  // Default-off: existing profiles without a choice were migrated to an explicit true on load.
  return settings?.showMobileButton === true
}

export function shouldShowAutomationsButton(
  settings: Partial<Pick<GlobalSettings, 'showAutomationsButton'>> | null | undefined
): boolean {
  return settings?.showAutomationsButton !== false
}

export function shouldShowArtifactsButton(
  settings: Partial<Pick<GlobalSettings, 'showArtifactsButton'>> | null | undefined
): boolean {
  return settings?.showArtifactsButton === true
}

export function shouldShowSkillsButton(
  settings: Partial<Pick<GlobalSettings, 'showSkillsButton'>> | null | undefined
): boolean {
  return settings?.showSkillsButton === true
}

export function shouldShowAgentDashboardButton(
  settings: Partial<Pick<GlobalSettings, 'experimentalAgentDashboardPopout'>> | null | undefined
): boolean {
  return settings?.experimentalAgentDashboardPopout === true
}

const AgentDashboardSidebarEntry = lazyWithRetry(
  () => import('../../dashboard/sidebar/AgentDashboardSidebarEntry')
)

const SidebarNav = React.memo(function SidebarNav({
  projectScoped = false
}: {
  projectScoped?: boolean
}) {
  const t = useTranslate()
  const botsEnabled = useBotsEnabled()
  const projectClaim = useCurrentWindowProjectClaim()
  const repos = useAppStoreKey('repos')
  const hasRealProjects = React.useMemo(
    () => repos.some((repo) => !isStarterProject(repo)),
    [repos]
  )
  const projectName = React.useMemo(() => {
    if (!projectScoped || !projectClaim) {
      return null
    }
    return findProjectWindowRepo(repos, projectClaim)?.displayName ?? projectClaim.repoId
  }, [projectClaim, projectScoped, repos])
  const worktreePaletteShortcutCombos = useShortcutKeyComboDetails('worktree.palette')
  const openModal = appStoreActions.openModal
  const showAgentDashboardButton = useAppStoreKey('settings', (settings) =>
    shouldShowAgentDashboardButton(settings)
  )

  return (
    <div
      className="flex flex-col gap-0.5 px-2 pt-2 pb-1"
      data-contextual-tour-target="sidebar-navigation"
    >
      <button
        type="button"
        onClick={() => openModal('worktree-palette')}
        onPointerEnter={WorktreeJumpPalette.preload}
        onFocus={WorktreeJumpPalette.preload}
        aria-label={
          projectName
            ? t('sidebar.projectWindow.searchProject', 'Search {{project}}', {
                project: projectName
              })
            : botsEnabled
              ? t('bots.palette.sidebarSearchLabel', 'Search bots, workspaces, and browser tabs')
              : t('auto.components.sidebar.SidebarNav.0c3395fd32', 'Search workspaces and tabs')
        }
        className="group flex w-full items-center gap-2 rounded-md bg-worktree-sidebar-foreground/5 px-2 py-1.5 text-left text-[13px] font-medium tracking-tight text-worktree-sidebar-foreground/60 transition-colors hover:bg-worktree-sidebar-foreground/8"
      >
        <Search
          className={`size-4 shrink-0 ${SIDEBAR_NAV_DIMMED_ICON_CLASS_NAME}`}
          strokeWidth={1.75}
        />
        <span className="min-w-0 flex-1 truncate">
          {projectName
            ? t('sidebar.projectWindow.searchProject', 'Search {{project}}', {
                project: projectName
              })
            : t('auto.components.sidebar.SidebarNav.80611a8b10', 'Search')}
        </span>
        <span className="pointer-events-none hidden shrink-0 items-center gap-1 group-hover:flex group-focus-within:flex">
          {worktreePaletteShortcutCombos.map((combo) => (
            <ShortcutKeyCombo
              key={combo.keys.join('-')}
              keys={combo.keys}
              doubleTap={combo.doubleTap}
              className="inline-flex gap-0.5"
              keyCapClassName="min-w-4 border-worktree-sidebar-border/80 bg-worktree-sidebar-foreground/8 px-1 py-px text-[9px] text-worktree-sidebar-foreground/55 shadow-none"
              separatorClassName="text-[9px] text-worktree-sidebar-foreground/45"
            />
          ))}
        </span>
      </button>
      {projectScoped ? null : (
        <>
          {hasRealProjects ? <SetupGuideSidebarEntry /> : null}
          {showAgentDashboardButton ? (
            <React.Suspense fallback={null}>
              <AgentDashboardSidebarEntry />
            </React.Suspense>
          ) : null}
        </>
      )}
    </div>
  )
})

export default SidebarNav
