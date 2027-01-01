import { BrowserWindow, shell } from 'electron'
import { mainProcessState } from '../startup/main-process-state'
import { sendToFocusedFullWindow } from '../window/app-window-routing'
import { mainWindow } from '../window/app-window-registry'
import { safelyRevealWindow } from '../window/activation/focus-existing-window'

export const CERUDEN_DOCS_URL = 'https://ceruden.com/docs/'
export const CERUDEN_FEEDBACK_URL = 'https://github.com/eoinforker/ceruden/issues/new'

export type ExtraAppearanceMenuKey =
  | 'showArtifactsButton'
  | 'showSkillsButton'
  | 'showPluginsButton'

export function readExtraAppearanceSetting(key: ExtraAppearanceMenuKey): boolean {
  const settings = (mainProcessState.store ?? mainProcessState.nativeSettings)?.getSettings()
  return settings?.[key] === true
}

export function toggleExtraAppearanceSetting(
  key: ExtraAppearanceMenuKey,
  onAfterToggle: () => void
): void {
  const store = mainProcessState.store
  if (!store) {
    return
  }
  const current = store.getSettings()[key] === true
  store.updateSettings({ [key]: !current }, { notifyListeners: true })
  onAfterToggle()
}

export function openNewWorkspaceFromAppMenu(): void {
  sendToFocusedFullWindow('ui:openNewWorkspace')
}

export function closeTabFromAppMenu(): void {
  sendToFocusedFullWindow('ui:closeActiveTab')
}

export function openExternalHelpUrl(url: string): void {
  void shell.openExternal(url)
}

export function openKeyboardShortcutsFromAppMenu(): void {
  void import('../startup/main-window/main-window-actions')
    .then(({ openAppViewInMainWindow }) =>
      openAppViewInMainWindow({
        view: 'settings',
        settingsTarget: { pane: 'shortcuts', repoId: null }
      })
    )
    .catch((error: unknown) => {
      console.warn('[app-menu] Failed to open Keyboard Shortcuts:', error)
    })
}

export function openSetupWizardFromAppMenu(targetWindow?: Electron.BaseWindow | null): void {
  const store = mainProcessState.store
  if (!store) {
    return
  }
  const nextOnboarding = store.updateOnboarding({
    closedAt: null,
    outcome: null,
    lastCompletedStep: -1,
    checklist: { dismissed: false }
  })
  const window =
    (targetWindow instanceof BrowserWindow && !targetWindow.isDestroyed() ? targetWindow : null) ??
    mainWindow()
  if (!window || window.isDestroyed() || window.webContents.isDestroyed()) {
    return
  }
  safelyRevealWindow(window)
  const payload = JSON.stringify(nextOnboarding)
  void window.webContents
    .executeJavaScript(
      `window.dispatchEvent(new CustomEvent('ceruden:onboarding-reopened', { detail: ${payload} }))`
    )
    .catch((error: unknown) => {
      console.warn('[app-menu] Failed to notify renderer of Setup Wizard reopen:', error)
    })
}

export function openFolderFromAppMenu(targetWindow?: Electron.BaseWindow | null): void {
  const store = mainProcessState.store
  if (!store) {
    return
  }
  const parentWindow =
    (targetWindow instanceof BrowserWindow && !targetWindow.isDestroyed() ? targetWindow : null) ??
    BrowserWindow.getFocusedWindow() ??
    mainWindow()
  void (async () => {
    const [
      { showSingleFlightOpenDialog },
      { newestLocalProjectParent },
      { addLocalRepoFromPath },
      { invalidateAuthorizedRootsCache },
      { notifyReposChanged },
      { prepareLocalWorktreeRootForRepo },
      { restoreOrphanedChats }
    ] = await Promise.all([
      import('../ipc/dialogs/single-flight-open-dialog'),
      import('../ipc/repos/repo-folder-picker-handlers'),
      import('../ipc/repos/local-repo-registration'),
      import('../ipc/worktrees/removal/registered-worktree-roots-cache'),
      import('../ipc/repos/repos-changed-notification'),
      import('../workspaces/creation/worktree-root-preparation'),
      import('../runtime/repositories/orphaned-chat-restore')
    ])
    const result = await showSingleFlightOpenDialog(
      {
        defaultPath: newestLocalProjectParent(store.getRepos()),
        properties: ['openDirectory']
      },
      parentWindow
    )
    const selectedPath = result.canceled ? undefined : result.filePaths[0]
    if (!selectedPath) {
      return
    }
    const added = await addLocalRepoFromPath(store, selectedPath)
    if ('error' in added) {
      return
    }
    if (added.alreadyExisted) {
      await prepareLocalWorktreeRootForRepo(store, added.repo)
    } else {
      void restoreOrphanedChats(store, added.repo)
    }
    invalidateAuthorizedRootsCache()
    notifyReposChanged(mainWindow())
  })().catch((error: unknown) => {
    console.warn('[app-menu] Failed to open folder:', error)
  })
}
