import React from 'react'
import { Settings } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { SettingsTooltipLabel } from './SettingsTooltipLabel'
import { useSetupGuideProgress } from '../../setup-guide/use-setup-guide-progress'
import { useTranslate } from '@/i18n/use-translate'
import { useHelpMenuController, type SetupMilestones } from './help-menu-controller'
import { AppRailAccountMenu } from '@/components/app-rail/AppRailAccountMenu'
import { AppRailHelpMenu } from '@/components/app-rail/AppRailHelpMenu'
import { appStoreActions } from '@/store/actions'

/** Milestones to show in Help, or null once core setup is done. Runs setup-guide refresh work while mounted. */
export function useSetupMilestones(): SetupMilestones | null {
  const setupProgress = useSetupGuideProgress(true, false, false)
  const show = setupProgress.ready && setupProgress.coreDoneCount < setupProgress.coreTotal
  const done = setupProgress.coreDoneCount
  const total = setupProgress.coreTotal
  return React.useMemo(() => (show ? { done, total } : null), [show, done, total])
}

export function SidebarSettingsButton({
  projectScoped = false
}: {
  projectScoped?: boolean
} = {}): React.JSX.Element {
  const t = useTranslate()
  const openSettingsPage = appStoreActions.openSettingsPage
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={
            projectScoped
              ? t('sidebar.projectWindow.settingsOpensInMain', 'Settings (opens in main window)')
              : t('auto.components.sidebar.SidebarSettingsHelpMenu.a428c25998', 'Settings')
          }
          className="inline-flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 text-[13px] font-medium text-worktree-sidebar-foreground/75 transition-colors hover:bg-worktree-sidebar-foreground/6 hover:text-worktree-sidebar-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-worktree-sidebar-ring"
          onClick={openSettingsPage}
        >
          <Settings className="size-3.5 shrink-0" />
          <span>{t('auto.components.sidebar.SidebarSettingsHelpMenu.a428c25998', 'Settings')}</span>
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4} className="flex items-center gap-1.5">
        {projectScoped ? (
          t('sidebar.projectWindow.settingsOpensInMain', 'Settings (opens in main window)')
        ) : (
          <SettingsTooltipLabel />
        )}
      </TooltipContent>
    </Tooltip>
  )
}

export function SidebarSettingsHelpMenu({
  projectScoped = false,
  hideSettingsButton = false
}: {
  projectScoped?: boolean
  hideSettingsButton?: boolean
} = {}): React.JSX.Element {
  const t = useTranslate()
  const openSettingsPage = appStoreActions.openSettingsPage
  const milestones = useSetupMilestones()
  const help = useHelpMenuController(milestones, 'default')
  return (
    <div className="flex items-center gap-1">
      {hideSettingsButton ? null : (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              type="button"
              aria-label={
                projectScoped
                  ? t(
                      'sidebar.projectWindow.settingsOpensInMain',
                      'Settings (opens in main window)'
                    )
                  : t('auto.components.sidebar.SidebarSettingsHelpMenu.a428c25998', 'Settings')
              }
              className="text-muted-foreground"
              onClick={openSettingsPage}
            >
              <Settings className="size-3.5" />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4} className="flex items-center gap-1.5">
            {projectScoped ? (
              t('sidebar.projectWindow.settingsOpensInMain', 'Settings (opens in main window)')
            ) : (
              <SettingsTooltipLabel />
            )}
          </TooltipContent>
        </Tooltip>
      )}
      <AppRailHelpMenu placement="foot" help={help} milestones={milestones} tabStop />
      <AppRailAccountMenu placement="foot" tabStop />
      {/* Outside the menu so Send Feedback's dialog survives it closing. */}
      {help.dialog}
    </div>
  )
}
