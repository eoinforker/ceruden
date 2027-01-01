import React from 'react'
import {
  AlertTriangle,
  BookOpen,
  Bug,
  Compass,
  ExternalLink,
  Github,
  Keyboard,
  Loader2,
  MessageSquareText,
  RefreshCw,
  RotateCw,
  ScrollText,
  Sparkles
} from 'lucide-react'
import logo from '../../../../../../resources/logo.svg'
import { useAppStore } from '@/store/index'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { showOnboardingFromRenderer } from '../../onboarding/show-onboarding-event'
import { SetupGuideProgressRing } from '../../setup-guide/SetupGuideProgressRing'
import { useTranslate } from '@/i18n/use-translate'
import {
  getUpdateCheckClickOptions,
  getUpdateCheckHint
} from '@/app-shell/updates/update-check-click-options'
import { openHelpLink } from './help-link-open'
import type { HelpMenuDividers, SetupMilestones } from './help-menu-controller'
import { appStoreActions } from '@/store/actions'

const DOCS_URL = 'https://ceruden.com/docs/'
const CHANGELOG_URL = 'https://github.com/eoinforker/ceruden/releases'
const GITHUB_URL = 'https://github.com/eoinforker/ceruden'
const GITHUB_ISSUES_URL = 'https://github.com/eoinforker/ceruden/issues'
const NO_UPDATE_CHECK_MODIFIERS = {
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false
}

export const HELP_OPEN_CRASH_REPORT_EVENT = 'ceruden:help-open-crash-report'

function ExternalMenuItem({
  label,
  url,
  icon
}: {
  label: string
  url: string
  icon: React.ReactNode
}): React.JSX.Element {
  return (
    <DropdownMenuItem onSelect={() => openHelpLink(url)}>
      {icon}
      {label}
      <ExternalLink className="ml-auto size-3 text-muted-foreground" />
    </DropdownMenuItem>
  )
}

/** Help's Getting Started row (opens the setup guide). Shows setup progress when incomplete. */
export function MilestonesMenuItemContent({
  milestones,
  progress = 'ring'
}: {
  milestones: SetupMilestones | null
  progress?: 'ring' | 'badge'
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <DropdownMenuItem
      onSelect={() =>
        useAppStore.getState().openModal('setup-guide', { telemetrySource: 'help_menu' })
      }
    >
      <img
        src={logo}
        alt=""
        aria-hidden="true"
        className="size-3.5 object-contain invert opacity-55 dark:invert-0"
      />
      {t('menu.gettingStarted', 'Getting Started')}
      {milestones ? (
        progress === 'badge' ? (
          <span className="ml-auto rounded-full bg-muted px-1.5 text-[10px] leading-4 text-muted-foreground tabular-nums">
            {milestones.done}/{milestones.total}
          </span>
        ) : (
          <SetupGuideProgressRing
            done={milestones.done}
            total={milestones.total}
            sizeClassName="size-4"
            className="ml-auto"
          />
        )
      ) : null}
    </DropdownMenuItem>
  )
}

export function HelpMenuItems({
  milestones,
  dividers,
  isRestartingCeruden,
  onRestartCeruden,
  onOpenFeedback
}: {
  milestones: SetupMilestones | null
  dividers: HelpMenuDividers
  isRestartingCeruden: boolean
  onRestartCeruden: () => void
  onOpenFeedback: () => void
  lastShowOnboardingAtRef?: React.RefObject<number>
}): React.JSX.Element {
  const t = useTranslate()
  const openSettingsPage = appStoreActions.openSettingsPage
  const openSettingsTarget = appStoreActions.openSettingsTarget
  const updateStatus = useAppStoreKey('updateStatus')
  const updateCheckModifiersRef = React.useRef(NO_UPDATE_CHECK_MODIFIERS)
  const updateCheckHint = getUpdateCheckHint()

  const handleShowSetupWizard = (): void => {
    void showOnboardingFromRenderer()
  }

  const openExploreCeruden = (): void => {
    useAppStore.getState().openModal('feature-wall', { source: 'help_menu' })
  }

  const openShortcutsSettings = (): void => {
    openSettingsTarget({ pane: 'shortcuts', repoId: null })
    openSettingsPage()
  }

  const handleOpenCrashReport = (): void => {
    window.dispatchEvent(new CustomEvent(HELP_OPEN_CRASH_REPORT_EVENT))
  }

  const handleCheckForUpdatesPointerDown = (event: React.PointerEvent): void => {
    updateCheckModifiersRef.current = {
      altKey: event.altKey,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      shiftKey: event.shiftKey
    }
  }

  const handleCheckForUpdates = (): void => {
    const modifiers = updateCheckModifiersRef.current
    updateCheckModifiersRef.current = NO_UPDATE_CHECK_MODIFIERS
    void window.api.updater.check(getUpdateCheckClickOptions(modifiers))
  }

  const innerSeparator = dividers === 'default' ? <DropdownMenuSeparator /> : null

  return (
    <>
      <MilestonesMenuItemContent milestones={milestones} />
      <DropdownMenuItem className="whitespace-nowrap" onSelect={handleShowSetupWizard}>
        <Compass className="size-3.5" />
        {t('auto.components.sidebar.SidebarSettingsHelpMenu.b7e4d2a19c', 'Setup Wizard')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={openExploreCeruden}>
        <Sparkles className="size-3.5" />
        {t('menu.exploreCeruden', 'Explore Ceruden')}
      </DropdownMenuItem>
      {innerSeparator}
      <ExternalMenuItem
        label={t('auto.components.sidebar.SidebarSettingsHelpMenu.cdc87f897e', 'Docs')}
        url={DOCS_URL}
        icon={<BookOpen className="size-3.5" />}
      />
      <DropdownMenuItem onSelect={openShortcutsSettings}>
        <Keyboard className="size-3.5" />
        {t('auto.components.sidebar.SidebarSettingsHelpMenu.e565171a7c', 'Keyboard Shortcuts')}
      </DropdownMenuItem>
      <ExternalMenuItem
        label={t('auto.components.sidebar.SidebarSettingsHelpMenu.5f83d86d92', 'Changelog')}
        url={CHANGELOG_URL}
        icon={<ScrollText className="size-3.5" />}
      />
      {innerSeparator}
      <DropdownMenuItem onSelect={onOpenFeedback}>
        <MessageSquareText className="size-3.5" />
        {t('auto.components.sidebar.SidebarSettingsHelpMenu.4cf5b868d7', 'Send Feedback')}
      </DropdownMenuItem>
      <DropdownMenuItem onSelect={handleOpenCrashReport}>
        <AlertTriangle className="size-3.5" />
        {t('menu.reportCrash', 'Report Crash...')}
      </DropdownMenuItem>
      <ExternalMenuItem
        label={t('auto.components.sidebar.SidebarSettingsHelpMenu.5687ab246a', 'GitHub')}
        url={GITHUB_URL}
        icon={<Github className="size-3.5" />}
      />
      <ExternalMenuItem
        label={t('auto.components.sidebar.SidebarFeedbackDialog.d245c4ef6c', 'GitHub issues')}
        url={GITHUB_ISSUES_URL}
        icon={<Bug className="size-3.5" />}
      />
      <DropdownMenuSeparator />
      <DropdownMenuItem
        disabled={updateStatus.state === 'checking' || updateStatus.state === 'downloading'}
        onPointerDown={handleCheckForUpdatesPointerDown}
        onSelect={handleCheckForUpdates}
        title={updateCheckHint}
      >
        {updateStatus.state === 'checking' ? (
          <Loader2 className="size-3.5 animate-spin" />
        ) : (
          <RefreshCw className="size-3.5" />
        )}
        {t('auto.components.sidebar.SidebarSettingsHelpMenu.29c56f30ee', 'Check for Updates')}
      </DropdownMenuItem>
      {innerSeparator}
      <DropdownMenuItem onSelect={onRestartCeruden} disabled={isRestartingCeruden}>
        <RotateCw className="size-3.5" />
        {t('auto.components.sidebar.SidebarSettingsHelpMenu.ad3d3ed7f1', 'Restart Ceruden')}
      </DropdownMenuItem>
    </>
  )
}
