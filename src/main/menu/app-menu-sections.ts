import { translateMain } from '../i18n/main-i18n'
import { labeledAppMenuRole } from './labeled-app-menu-role'
import { createAppMenuQuitItems, type AppMenuQuitHandlers } from './app-menu-quit-item'
import {
  CERUDEN_DOCS_URL,
  CERUDEN_FEEDBACK_URL,
  closeTabFromAppMenu,
  openExternalHelpUrl,
  openFolderFromAppMenu,
  openKeyboardShortcutsFromAppMenu,
  openNewWorkspaceFromAppMenu,
  openSetupWizardFromAppMenu,
  readExtraAppearanceSetting,
  toggleExtraAppearanceSetting
} from './app-menu-actions'
import type { KeybindingActionId } from '../../shared/keybindings/types'

export type AppearanceMenuState = {
  showTasksButton: boolean
  showAutomationsButton: boolean
  showArtifactsButton?: boolean
  showSkillsButton?: boolean
  showPluginsButton?: boolean
  showMobileButton: boolean
  showTitlebarAppName: boolean
  statusBarVisible: boolean
}

export type AppearanceMenuKey =
  | 'showTasksButton'
  | 'showAutomationsButton'
  | 'showMobileButton'
  | 'showTitlebarAppName'
  | 'statusBarVisible'

type ShortcutHintFn = (
  label: string,
  actionId: KeybindingActionId
) => Pick<Electron.MenuItemConstructorOptions, 'label' | 'accelerator' | 'registerAccelerator'>

export function buildFileMenu(options: {
  isMac: boolean
  shortcutHint: ShortcutHintFn
  settingsItem: Electron.MenuItemConstructorOptions
  quitHandlers: AppMenuQuitHandlers
  onOpenNewWorkspace?: () => void
  onOpenFolder?: (window?: Electron.BaseWindow | null) => void
  onCloseTab?: () => void
}): Electron.MenuItemConstructorOptions {
  const {
    isMac,
    shortcutHint,
    settingsItem,
    quitHandlers,
    onOpenNewWorkspace,
    onOpenFolder,
    onCloseTab
  } = options
  return {
    label: translateMain('menu.file', 'File'),
    submenu: [
      {
        ...shortcutHint(translateMain('menu.newWorkspace', 'New Workspace'), 'workspace.create'),
        click: () => (onOpenNewWorkspace ? onOpenNewWorkspace() : openNewWorkspaceFromAppMenu())
      },
      {
        label: translateMain('menu.openFolder', 'Open Folder...'),
        click: (_menuItem, window) =>
          onOpenFolder ? onOpenFolder(window) : openFolderFromAppMenu(window)
      },
      { type: 'separator' },
      {
        ...shortcutHint(translateMain('menu.closeTab', 'Close Tab'), 'tab.close'),
        click: () => (onCloseTab ? onCloseTab() : closeTabFromAppMenu())
      },
      ...(isMac
        ? []
        : ([
            { type: 'separator' },
            settingsItem,
            { type: 'separator' },
            ...createAppMenuQuitItems(quitHandlers)
          ] satisfies Electron.MenuItemConstructorOptions[]))
    ]
  }
}

export function buildAppearanceSubmenu(options: {
  isMac: boolean
  appearance: AppearanceMenuState
  shortcutHint: ShortcutHintFn
  onToggleLeftSidebar: () => void
  onToggleRightSidebar: () => void
  onToggleAppearance: (key: AppearanceMenuKey) => void
  onRebuildMenu: () => void
}): Electron.MenuItemConstructorOptions {
  const {
    isMac,
    appearance,
    shortcutHint,
    onToggleLeftSidebar,
    onToggleRightSidebar,
    onToggleAppearance,
    onRebuildMenu
  } = options
  const showArtifactsButton =
    appearance.showArtifactsButton ?? readExtraAppearanceSetting('showArtifactsButton')
  const showSkillsButton =
    appearance.showSkillsButton ?? readExtraAppearanceSetting('showSkillsButton')
  const showPluginsButton =
    appearance.showPluginsButton ?? readExtraAppearanceSetting('showPluginsButton')

  return {
    label: translateMain('menu.appearance', 'Appearance'),
    submenu: [
      {
        // Display hints only: native accelerators bypass markdown bold handling and renderer-owned sidebar state.
        ...shortcutHint(
          translateMain('menu.toggleLeftSidebar', 'Toggle Left Sidebar'),
          'sidebar.left.toggle'
        ),
        click: () => onToggleLeftSidebar()
      },
      {
        ...shortcutHint(
          translateMain('menu.toggleRightSidebar', 'Toggle Right Sidebar'),
          'sidebar.right.toggle'
        ),
        click: () => onToggleRightSidebar()
      },
      {
        label: translateMain('menu.showStatusBar', 'Show Status Bar'),
        type: 'checkbox',
        checked: appearance.statusBarVisible,
        click: () => onToggleAppearance('statusBarVisible')
      },
      { type: 'separator' },
      {
        label: translateMain('menu.showTasksButton', 'Show Tasks Button'),
        type: 'checkbox',
        checked: appearance.showTasksButton,
        click: () => onToggleAppearance('showTasksButton')
      },
      {
        label: translateMain('menu.showAutomationsButton', 'Show Automations Button'),
        type: 'checkbox',
        checked: appearance.showAutomationsButton,
        click: () => onToggleAppearance('showAutomationsButton')
      },
      {
        label: translateMain('menu.showArtifactsButton', 'Show Artifacts Button'),
        type: 'checkbox',
        checked: showArtifactsButton,
        click: () => toggleExtraAppearanceSetting('showArtifactsButton', onRebuildMenu)
      },
      {
        label: translateMain('menu.showSkillsButton', 'Show Skills Button'),
        type: 'checkbox',
        checked: showSkillsButton,
        click: () => toggleExtraAppearanceSetting('showSkillsButton', onRebuildMenu)
      },
      {
        label: translateMain('menu.showPluginsButton', 'Show Plugins Button'),
        type: 'checkbox',
        checked: showPluginsButton,
        click: () => toggleExtraAppearanceSetting('showPluginsButton', onRebuildMenu)
      },
      {
        label: translateMain('menu.showMobileButton', 'Show Ceruden Mobile Button'),
        type: 'checkbox',
        checked: appearance.showMobileButton,
        click: () => onToggleAppearance('showMobileButton')
      },
      ...(isMac
        ? ([
            {
              label: translateMain('menu.showTitlebarAppName', 'Show Titlebar App Name'),
              type: 'checkbox',
              checked: appearance.showTitlebarAppName,
              click: () => onToggleAppearance('showTitlebarAppName')
            }
          ] satisfies Electron.MenuItemConstructorOptions[])
        : [])
    ]
  }
}

export function buildHelpMenu(options: {
  isMac: boolean
  checkForUpdatesItem: Electron.MenuItemConstructorOptions
  onOpenSetupGuide: (window?: Electron.BaseWindow | null) => void
  onOpenSetupWizard?: (window?: Electron.BaseWindow | null) => void
  onOpenFeatureTour: (window?: Electron.BaseWindow | null) => void
  onOpenFeedback?: (window?: Electron.BaseWindow | null) => void
  onOpenCrashReport: (window?: Electron.BaseWindow | null) => void
}): Electron.MenuItemConstructorOptions {
  const {
    isMac,
    checkForUpdatesItem,
    onOpenSetupGuide,
    onOpenSetupWizard,
    onOpenFeatureTour,
    onOpenFeedback,
    onOpenCrashReport
  } = options
  return {
    label: translateMain('menu.help', 'Help'),
    submenu: [
      {
        label: translateMain('menu.gettingStarted', 'Getting Started'),
        click: (_menuItem, window) => onOpenSetupGuide(window)
      },
      {
        label: translateMain('menu.setupWizard', 'Setup Wizard'),
        click: (_menuItem, window) =>
          onOpenSetupWizard ? onOpenSetupWizard(window) : openSetupWizardFromAppMenu(window)
      },
      {
        label: translateMain('menu.exploreCeruden', 'Explore Ceruden'),
        click: (_menuItem, window) => onOpenFeatureTour(window)
      },
      { type: 'separator' },
      {
        label: translateMain('menu.docs', 'Docs'),
        click: () => openExternalHelpUrl(CERUDEN_DOCS_URL)
      },
      {
        label: translateMain('menu.keyboardShortcuts', 'Keyboard Shortcuts'),
        click: () => openKeyboardShortcutsFromAppMenu()
      },
      { type: 'separator' },
      {
        label: translateMain('menu.sendFeedback', 'Send Feedback'),
        click: (_menuItem, window) =>
          onOpenFeedback ? onOpenFeedback(window) : openExternalHelpUrl(CERUDEN_FEEDBACK_URL)
      },
      {
        label: translateMain('menu.reportCrash', 'Report Crash...'),
        click: (_menuItem, window) => onOpenCrashReport(window)
      },
      ...(isMac
        ? []
        : ([
            { type: 'separator' },
            labeledAppMenuRole('about', 'menu.about', 'About Ceruden'),
            checkForUpdatesItem
          ] satisfies Electron.MenuItemConstructorOptions[]))
    ]
  }
}
