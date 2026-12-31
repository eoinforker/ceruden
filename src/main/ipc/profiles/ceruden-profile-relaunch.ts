import { BrowserWindow, dialog, type WebContents } from 'electron'
import { relaunchApp, type AppRelaunchReason } from '../../startup/quit/app-relaunch'
import { quitProcess } from '../../startup/quit/process-quit-request'
import { translateMain } from '../../i18n/main-i18n'
import type { CerudenProfileAppExit } from '../../../shared/ceruden-profiles/ceruden-profiles'

type ProfileRelaunchReason = Extract<AppRelaunchReason, `profile-${string}`>

export type ProfileReopenNotice = 'profile-switched' | 'project-moved'

async function showReopenCerudenNotice(
  sender: WebContents,
  notice: ProfileReopenNotice
): Promise<void> {
  const window = sender.isDestroyed() ? null : BrowserWindow.fromWebContents(sender)
  // Skip headless and hidden windows so the notice cannot hold the quit open unseen.
  if (!window?.isVisible()) {
    return
  }
  const title =
    notice === 'profile-switched'
      ? translateMain('cerudenProfiles.reopenNotice.switchedTitle', 'Profile switched')
      : translateMain('cerudenProfiles.reopenNotice.movedTitle', 'Project moved')
  await dialog.showMessageBox(window, {
    type: 'info',
    buttons: [translateMain('cerudenProfiles.reopenNotice.okButton', 'OK')],
    defaultId: 0,
    title,
    message: title,
    detail: translateMain('cerudenProfiles.reopenNotice.detail', 'Reopen Ceruden to finish.')
  })
}

/** Pass reopenNotice only when the change committed; a failed relaunch then tells the user to reopen Ceruden. */
export function scheduleProfileRelaunch(
  reason: ProfileRelaunchReason,
  sender: WebContents,
  reopenNotice?: ProfileReopenNotice
): CerudenProfileAppExit {
  if (!sender.isDestroyed()) {
    sender.send('app:restart-committed')
  }
  // Normal quit preserves renderer scrollback, PTY teardown, stats flush and final daemon checkpoints.
  const scheduleQuit = (): void => {
    setTimeout(quitProcess, 150)
  }
  try {
    relaunchApp(reason)
  } catch {
    // The profile change cannot be undone, so Ceruden still quits; relaunchApp recorded the failure.
    if (reopenNotice) {
      void showReopenCerudenNotice(sender, reopenNotice)
        .catch(() => {})
        .then(scheduleQuit)
    } else {
      scheduleQuit()
    }
    return 'relaunch-failed'
  }
  scheduleQuit()
  return 'relaunching'
}
