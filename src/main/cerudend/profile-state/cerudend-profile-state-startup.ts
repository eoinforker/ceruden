import { createProfileStateStoreForStartup } from '../../persistence/profile-state/startup/profile-state-startup-authority'
import type { ProfileStateStoreFactoryResult } from '../../persistence/profile-state/startup/profile-state-store-factory'
import { ensureActiveCerudenProfile } from '../../ceruden-profiles/profile-index-store'
import { initializeTeamCapabilities } from '../../ceruden-profiles/cloud-auth/initialize-team-capabilities'
import { initCerudenProfilePaths } from '../../ceruden-profiles/profile-storage-paths'
import { initSshHostKeyStoreFile } from '../../ssh/host-keys/ssh-host-key-store'
import { initCerudendHeldFenceTokenFile } from '../../managed-server/activation/cerudend-held-fence-tokens'
import { emitCerudendProfileStateAuthoritySelected } from './cerudend-profile-state-telemetry'
import { isWslHostCerudendProcess } from '../../wsl/filesystem/wsl-guest-windows-drive-path'
import { recordCerudendServedProfile } from '../cerudend-served-profile'
import { loadOrchestrationDbClassIfPresent } from '../../runtime/orchestration/db/orchestration-db-class'

/** WSL hosts are held to a per-distro memory budget; the idle writer thread costs ~13-15 MB. */
export const WSL_HOST_PROFILE_WRITER_IDLE_STOP_MS = 60_000

/** SSH hosts keep their writer thread running; WSL hosts and desktop retire it when idle. */
export function cerudendProfileWriterIdleStopMs(
  isWslHost: () => boolean = isWslHostCerudendProcess
): number | undefined {
  return isWslHost() ? WSL_HOST_PROFILE_WRITER_IDLE_STOP_MS : undefined
}

/** Main's WSL startup steps, for a desktop backend core that loads the store in main's place. */
export type ProfileStateWslStartup = {
  /** Before the saved drive answers: a pending UNC conversion rewrites the profile on disk. */
  beforeDriveAnswers(profileId: string): Promise<void>
  /** After them, before the store: the move fence and the moved chats checked against it. */
  beforeStore(): Promise<void>
  /** Once project drives are classified: interrupted moves are reset or finished, bounded. */
  afterDrives(store: ProfileStateStoreFactoryResult['store']): Promise<void>
}

let desktopCoreWslStartup: ProfileStateWslStartup | undefined

/** Only the desktop backend core sets these, before activation; an cerudend core never does. */
export function setDesktopCoreWslStartup(steps: ProfileStateWslStartup | undefined): void {
  desktopCoreWslStartup = steps
}

type CerudendProfileStateStartup = {
  store: ProfileStateStoreFactoryResult['store']
  authority: {
    backend: ProfileStateStoreFactoryResult['backend']
    classification: ProfileStateStoreFactoryResult['classification']
    authority_mode: 'sqlite-established'
    runtime: 'cerudend'
    migrated: boolean
  }
}

const FAST_WINDOW_PROFILE_WRITER_IDLE_STOP_MS = 5_000

export async function createCerudendProfileStateStartup(
  userDataPath: string,
  options?: {
    behindFastWindow?: boolean
    writerIdleStopMs?: number
    initializeHomeWorkspace?: boolean
  }
): Promise<CerudendProfileStateStartup> {
  const wsl = desktopCoreWslStartup
  initCerudenProfilePaths()
  const profile = ensureActiveCerudenProfile(userDataPath)
  await initializeTeamCapabilities(userDataPath, profile.profile)
  await wsl?.beforeDriveAnswers(profile.profile.id)
  // As main does: install the access gate's mapped-drive checks, then seed saved drive answers,
  // before the store loads, so a backend or cerudend core gates a WSL-mapped project like main.
  const { loadWslMappedDriveStartup } =
    await import('../../wsl/filesystem/wsl-mapped-drive-startup')
  const classifyProjectDrives = await loadWslMappedDriveStartup(userDataPath)
  await wsl?.beforeStore()
  const behindFastWindow = options?.behindFastWindow === true
  const writerIdleStopMs =
    options?.writerIdleStopMs ??
    (behindFastWindow ? FAST_WINDOW_PROFILE_WRITER_IDLE_STOP_MS : cerudendProfileWriterIdleStopMs())
  const initializeHomeWorkspace =
    options?.initializeHomeWorkspace ?? (behindFastWindow || undefined)
  // Real persistence avoids falsely empty RPCs; headless authority keeps automations owned by this host.
  const result = await createProfileStateStoreForStartup({
    userDataPath,
    dataFile: profile.dataFile,
    databaseFile: profile.stateDatabaseFile,
    profileId: profile.profile.id,
    runtime: 'cerudend',
    storageAuthority: 'runtime',
    writerIdleStopMs,
    ...(initializeHomeWorkspace !== undefined ? { initializeHomeWorkspace } : {})
  })
  const authority = {
    backend: result.backend,
    classification: result.classification,
    authority_mode: 'sqlite-established' as const,
    runtime: 'cerudend' as const,
    migrated: result.migrated
  }
  try {
    // Before any scan, sweep or restore reads a project's drive: only a known WSL letter is gated.
    await classifyProjectDrives(result.store)
    await wsl?.afterDrives(result.store)
    initSshHostKeyStoreFile(profile.dataFile)
    initCerudendHeldFenceTokenFile(profile.dataFile)
    emitCerudendProfileStateAuthoritySelected(authority)
    recordCerudendServedProfile(profile.profile.id)
    // Restart recovery reads an existing orchestration database synchronously during construction.
    await loadOrchestrationDbClassIfPresent(result.store, userDataPath)
    return { store: result.store, authority }
  } catch (error) {
    try {
      await result.store.freezeWritesAsync()
    } catch (closeError) {
      console.error(
        '[persistence] Failed to close profile persistence after startup failure:',
        closeError
      )
    }
    throw error
  }
}
