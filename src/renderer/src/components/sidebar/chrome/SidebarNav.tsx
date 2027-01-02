import React from 'react'
import { Clock, Plus, Puzzle, Search } from 'lucide-react'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import { useShortcutKeyComboDetails } from '@/lib/keyboard/useShortcutLabel'
import { ShortcutKeyCombo } from '@/components/ui/ShortcutKeyCombo'
import { SetupGuideSidebarEntry } from '../../setup-guide/SetupGuideSidebarEntry'
import { SIDEBAR_NAV_DIMMED_ICON_CLASS_NAME } from './sidebar-nav-controls'
import { WorktreeJumpPalette } from '@/components/worktree-jump/worktree-jump-palette-preload'
import {
  activateRailDestination,
  selectCurrentRailDestination
} from '@/components/app-rail/app-rail-destinations'
import { useTranslate } from '@/i18n/use-translate'
import { lazyWithRetry } from '@/app-shell/startup/lazy-with-retry'
import { cn } from '@/lib/class-names'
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
  const currentDestination = useAppStoreFields(['activeView'], selectCurrentRailDestination)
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

  const handleNewChat = (): void => {
    appStoreActions.setActiveView('terminal')
    appStoreActions.setActiveWorktree(null)
  }

  return (
    <div
      className="flex flex-col gap-0.5 px-2 pt-2 pb-1"
      data-contextual-tour-target="sidebar-navigation"
    >
      {projectScoped ? null : (
        <button
          type="button"
          onClick={handleNewChat}
          className="group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-medium tracking-tight text-worktree-sidebar-foreground/85 transition-colors hover:bg-worktree-sidebar-foreground/8 hover:text-worktree-sidebar-foreground cursor-pointer"
        >
          <Plus
            className="size-4 shrink-0 text-worktree-sidebar-foreground/70 group-hover:text-worktree-sidebar-foreground"
            strokeWidth={1.75}
          />
          <span className="min-w-0 flex-1 truncate">{t('sidebar.nav.newChat', 'New chat')}</span>
        </button>
      )}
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
        className="group flex w-full items-center gap-2 rounded-md bg-worktree-sidebar-foreground/5 px-2 py-1.5 text-left text-[13px] font-medium tracking-tight text-worktree-sidebar-foreground/65 transition-colors hover:bg-worktree-sidebar-foreground/8 cursor-pointer"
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
          <button
            type="button"
            onClick={() => activateRailDestination('automations')}
            aria-current={currentDestination === 'automations' ? 'page' : undefined}
            className={cn(
              'group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-medium tracking-tight transition-colors cursor-pointer',
              currentDestination === 'automations'
                ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
                : 'text-worktree-sidebar-foreground/75 hover:bg-worktree-sidebar-foreground/6 hover:text-worktree-sidebar-foreground'
            )}
          >
            <Clock
              className={`size-4 shrink-0 ${SIDEBAR_NAV_DIMMED_ICON_CLASS_NAME}`}
              strokeWidth={1.75}
            />
            <span className="min-w-0 flex-1 truncate">
              {t('sidebar.nav.automations', 'Automations')}
            </span>
          </button>
          <button
            type="button"
            onClick={() => activateRailDestination('plugins')}
            aria-current={currentDestination === 'plugins' ? 'page' : undefined}
            className={cn(
              'group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] font-medium tracking-tight transition-colors cursor-pointer',
              currentDestination === 'plugins'
                ? 'bg-worktree-sidebar-accent text-worktree-sidebar-accent-foreground'
                : 'text-worktree-sidebar-foreground/75 hover:bg-worktree-sidebar-foreground/6 hover:text-worktree-sidebar-foreground'
            )}
          >
            <Puzzle
              className={`size-4 shrink-0 ${SIDEBAR_NAV_DIMMED_ICON_CLASS_NAME}`}
              strokeWidth={1.75}
            />
            <span className="min-w-0 flex-1 truncate">{t('sidebar.nav.plugins', 'Plugins')}</span>
          </button>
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
