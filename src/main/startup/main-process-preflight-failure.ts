import { app, dialog } from 'electron'
import { prepareEarlyMainUiLanguage, translateMain } from '../i18n/main-i18n'
import { formatProfileStateStartupFailure } from '../persistence/profile-state/startup/profile-state-startup-failure'
import { isBackgroundLaunch } from '../window/activation/foreground-activation-policy'
import { mainProcessState as state } from './main-process-state'
import { isServer } from './serve-launch/behind-fast-window'
import { SINGLE_INSTANCE_ALREADY_RUNNING_EXIT_CODE } from '../../shared/app-lifecycle/launch/single-instance-exit-code'
import { setJournalRetirementDesktop } from '../native-chat/agent-session-journal/journal-legacy-retirement-desktop'
import { acquireDesktopProfileInstanceLock } from './profile-startup/desktop-profile-instance-lock'
import { acquireProfileStateRuntimeAdmission } from '../persistence/profile-state/access/profile-state-access'
import { getActiveProfileStateLocation } from '../persistence/profile-state/offline-access/profile-state-active-location'
import { recoverPendingProfileProjectMoves } from '../ceruden-profiles/project-transfer/profile-project-move-intent'
import {
  readFastWindowLockHolder,
  requestFastWindowHandover
} from './serve-launch/fast-window-handover'

let pendingHandover: (() => Promise<boolean>) | null = null
const afterProfileLockCallbacks: (() => void)[] = []

/** Runs immediately when the profile lock is already held, or once async fast-window handover completes. */
export function runAfterDesktopProfileLock(fn: () => void): void {
  if (pendingHandover) {
    afterProfileLockCallbacks.push(fn)
  } else {
    fn()
  }
}

export function claimDesktopProfileAdmission(userDataPath: string): void {
  runAfterDesktopProfileLock(() => {
    state.profileStateAdmission = acquireProfileStateRuntimeAdmission(userDataPath)
  })
}

export function recoverDesktopProfileMoves(resolveProfileUserDataPath: () => string): void {
  runAfterDesktopProfileLock(() => {
    const profileUserDataPath = resolveProfileUserDataPath()
    recoverPendingProfileProjectMoves(
      profileUserDataPath,
      getActiveProfileStateLocation(profileUserDataPath)?.profileId
    )
  })
}

export async function completePendingDesktopProfileLock(): Promise<boolean> {
  const finish = pendingHandover
  pendingHandover = null
  const callbacks = afterProfileLockCallbacks.splice(0)
  if (!finish) {
    return true
  }
  const acquired = await finish()
  if (!acquired) {
    return false
  }
  for (const callback of callbacks) {
    callback()
  }
  return true
}

/** False when cerudend holds the profile; initiates non-blocking handover when a fast-window engine holds it. */
export function acquireDesktopProfileLockOrExplain(userDataPath: string): boolean {
  const profileLock = acquireDesktopProfileInstanceLock(userDataPath)
  if (profileLock.state === 'acquired') {
    // Until guest detection succeeds, retirement has no desktop permission.
    void setJournalRetirementDesktop(profileLock.lock, app.isPackaged, isServer()).catch(() => {})
    return true
  }
  if (profileLock.state !== 'held') {
    return true
  }
  if (!isServer()) {
    const holder = readFastWindowLockHolder(userDataPath)
    if (holder) {
      // Fire handover now so headless engine teardown overlaps with Electron app.whenReady().
      const handover = requestFastWindowHandover({
        userDataPath,
        holder,
        retryAcquire: () => acquireDesktopProfileInstanceLock(userDataPath)
      })
      pendingHandover = async () => {
        const finalLock = (await handover) ?? profileLock
        if (finalLock.state === 'acquired') {
          void setJournalRetirementDesktop(finalLock.lock, app.isPackaged, isServer()).catch(
            () => {}
          )
          return true
        }
        if (finalLock.state !== 'held') {
          return true
        }
        handleMainProcessPreflightFailure(
          new Error(finalLock.message),
          SINGLE_INSTANCE_ALREADY_RUNNING_EXIT_CODE
        )
        return false
      }
      return true
    }
  }
  handleMainProcessPreflightFailure(
    new Error(profileLock.message),
    SINGLE_INSTANCE_ALREADY_RUNNING_EXIT_CODE
  )
  return false
}

/** Ends a failed preflight without showing a Linux dialog before Electron is ready. */
export function handleMainProcessPreflightFailure(error: unknown, exitCode = 1): void {
  const shouldShowDialog = !state.isServeMode && !isBackgroundLaunch()
  state.desktopActivationGate = null
  const admission = state.profileStateAdmission
  state.profileStateAdmission = undefined
  try {
    admission?.release()
  } catch (releaseError) {
    console.warn('[startup] Could not release profile state admission:', releaseError)
  }

  const showDialogAndExit = (): void => {
    try {
      // Built here so Linux reads the system-language catalog loaded after ready.
      const message =
        formatProfileStateStartupFailure(error, translateMain) ??
        (error instanceof Error ? error.message : String(error))
      dialog.showErrorBox(translateMain('startupFailure.title', 'Ceruden could not start'), message)
    } catch (dialogError) {
      console.warn('[startup] Could not show startup failure:', dialogError)
    } finally {
      app.exit(exitCode)
    }
  }
  if (process.platform === 'linux' && shouldShowDialog) {
    try {
      void app
        .whenReady()
        .then(prepareEarlyMainUiLanguage)
        .then(showDialogAndExit, () => app.exit(exitCode))
    } catch {
      app.exit(exitCode)
    }
  } else if (shouldShowDialog) {
    // Why: pre-ready exit must stay synchronous, so this can't await the lazily loaded catalog.
    showDialogAndExit()
  } else {
    app.exit(exitCode)
  }
}
