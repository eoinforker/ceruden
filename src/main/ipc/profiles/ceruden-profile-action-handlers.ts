import { ipcMain } from 'electron'
import type { Store } from '../../persistence/loading-store/store'
import type {
  CreateLocalCerudenProfileArgs,
  CreateLocalCerudenProfileResult,
  CreateCloudLinkedCerudenProfileArgs,
  CreateCloudLinkedCerudenProfileResult,
  FindCerudenProfileProjectsByPathArgs,
  FindCerudenProfileProjectsByPathResult,
  CerudenProfileAppExit,
  RefreshCurrentCerudenProfileAuthResult,
  SwitchCerudenProfileArgs,
  SwitchCerudenProfileResult,
  TransferCerudenProfileProjectArgs,
  TransferCerudenProfileProjectResult,
  ConnectCurrentCerudenProfileResult,
  SelectCerudenProfileOrgArgs,
  SelectCerudenProfileOrgResult,
  SignOutCurrentCerudenProfileResult
} from '../../../shared/ceruden-profiles/ceruden-profiles'
import {
  createLocalCerudenProfile,
  getCerudenProfileListState,
  setActiveCerudenProfile
} from '../../ceruden-profiles/profile-index-store'
import { initializeNewCerudenProfileState } from '../../ceruden-profiles/storage/new-profile-state'
import { getProfileUserDataPath } from '../../ceruden-profiles/profile-storage-paths'
import { transferCerudenProfileProject } from '../../ceruden-profiles/project-transfer/profile-project-transfer'
import { transferActiveProfileProject } from '../../ceruden-profiles/project-transfer/profile-active-transfer'
import { findCerudenProfileProjectsByPath } from '../../ceruden-profiles/catalog/profile-project-presence'
import {
  flushActiveProfileBeforeFileMutation,
  flushActiveProfileBeforeRelaunch
} from '../../ceruden-profiles/storage/profile-persistence-deadline'
import { normalizeExecutionHostId } from '../../../shared/execution-host/execution-host'
import type { CerudenAccountService } from '../../ceruden-profiles/ceruden-account-service'
import {
  isCerudenCloudConsoleSection,
  type CerudenCloudConsoleOpenResult
} from '../../../shared/ceruden-cloud-console'
import { cancelCerudenCloudSignIn } from '../../ceruden-profiles/cloud-auth/profile-cloud-sign-in-progress'
import { isSignInRequiredByManagedPolicy } from '../../ceruden-profiles/managed-policy/managed-policy-state'
import { profileIdFromArgs } from './ceruden-profile-id-arg'
import { scheduleProfileRelaunch } from './ceruden-profile-relaunch'
import { transferProjectArgsFromUnknown } from './ceruden-profile-project-transfer-args'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'

export type RegisterCerudenProfileHandlersOptions = {
  onBeforeRelaunch?: () => void | Promise<void>
  onRelaunchCommitted?: () => void
}

function findProjectsByPathArgsFromUnknown(args: unknown): FindCerudenProfileProjectsByPathArgs {
  if (!args || typeof args !== 'object') {
    throw new Error('invalid_ceruden_profile_project_path')
  }
  const candidate: Record<string, unknown> = { ...args }
  const path = typeof candidate.path === 'string' ? candidate.path.trim() : ''
  if (!path) {
    throw new Error('invalid_ceruden_profile_project_path')
  }
  let executionHostId: FindCerudenProfileProjectsByPathArgs['executionHostId'] = null
  if (candidate.executionHostId !== null && candidate.executionHostId !== undefined) {
    if (typeof candidate.executionHostId !== 'string') {
      throw new Error('invalid_ceruden_profile_project_path')
    }
    executionHostId = normalizeExecutionHostId(candidate.executionHostId)
    if (!executionHostId) {
      throw new Error('invalid_ceruden_profile_project_path')
    }
  }
  return {
    path,
    connectionId:
      typeof candidate.connectionId === 'string' ? candidate.connectionId.trim() || null : null,
    executionHostId,
    excludeProfileId:
      typeof candidate.excludeProfileId === 'string'
        ? candidate.excludeProfileId.trim() || null
        : null
  }
}

function orgIdFromUnknown(args: unknown): string {
  if (!args || typeof args !== 'object') {
    throw new Error('invalid_ceruden_profile_org_selection')
  }
  const orgId = 'orgId' in args && typeof args.orgId === 'string' ? args.orgId.trim() : ''
  if (!orgId) {
    throw new Error('invalid_ceruden_profile_org_selection')
  }
  return orgId
}

function createCloudLinkedProfileArgsFromUnknown(
  args: unknown
): CreateCloudLinkedCerudenProfileArgs {
  if (!args || typeof args !== 'object') {
    return {}
  }
  const candidate: Record<string, unknown> = { ...args }
  const orgId = typeof candidate.orgId === 'string' ? candidate.orgId.trim() : undefined
  const name = typeof candidate.name === 'string' ? candidate.name.trim() : undefined
  return {
    ...(orgId ? { orgId } : {}),
    ...(name ? { name } : {})
  }
}

async function runBeforeProfileRelaunch(
  options: RegisterCerudenProfileHandlersOptions
): Promise<void> {
  try {
    // The active profile or its writer already changed before this hook.
    options.onRelaunchCommitted?.()
    await options.onBeforeRelaunch?.()
  } catch (error) {
    console.warn(
      '[ceruden-profiles] Pre-relaunch cleanup failed; continuing profile switch:',
      error instanceof Error ? error.name : typeof error
    )
  }
}

export function registerCerudenProfileActionHandlers(
  store: Store,
  cerudenAccount: CerudenAccountService,
  options: RegisterCerudenProfileHandlersOptions = {},
  ipc: IpcHandleRegistrar = ipcMain
): void {
  function initializeProfile(id: string): Promise<void> {
    const settings = store.getSettings()
    return initializeNewCerudenProfileState(
      id,
      settings.telemetry,
      getProfileUserDataPath(),
      settings
    )
  }

  ipc.handle(
    'cerudenProfiles:createLocal',
    async (
      _event,
      args?: CreateLocalCerudenProfileArgs
    ): Promise<CreateLocalCerudenProfileResult> => {
      if (isSignInRequiredByManagedPolicy()) {
        throw new Error('local_profile_disabled_by_managed_policy')
      }
      return createLocalCerudenProfile(args, getProfileUserDataPath(), initializeProfile)
    }
  )

  ipc.handle(
    'cerudenProfiles:switch',
    async (event, args: SwitchCerudenProfileArgs): Promise<SwitchCerudenProfileResult> => {
      const profileId = profileIdFromArgs(args)
      const current = getCerudenProfileListState()
      if (profileId === current.activeProfileId) {
        return { status: 'already-active' }
      }
      if (isSignInRequiredByManagedPolicy()) {
        const target = current.profiles.find((profile) => profile.id === profileId)
        if (!target || target.kind === 'local' || !target.cloud) {
          throw new Error('local_profile_disabled_by_managed_policy')
        }
      }

      // Flush the source profile before switching the startup index; keep its writer alive through relaunch cleanup.
      await flushActiveProfileBeforeRelaunch(store)
      setActiveCerudenProfile(profileId)
      await runBeforeProfileRelaunch(options)

      return {
        status: scheduleProfileRelaunch('profile-switch', event.sender, 'profile-switched')
      }
    }
  )

  ipc.handle(
    'cerudenProfiles:transferProject',
    async (
      event,
      rawArgs: TransferCerudenProfileProjectArgs
    ): Promise<TransferCerudenProfileProjectResult> => {
      const args = transferProjectArgsFromUnknown(rawArgs)
      const current = getCerudenProfileListState()
      if (args.targetProfileId === current.activeProfileId) {
        throw new Error('active_target_ceruden_profile_transfer_requires_relaunch')
      }
      if (args.mode === 'move' && args.sourceProfileId === current.activeProfileId) {
        // Finish transfer before relaunch side effects so validation failure cannot strand the app quitting.
        const result = await transferActiveProfileProject(
          args,
          getProfileUserDataPath(),
          store,
          async () => {
            await runBeforeProfileRelaunch(options)
            scheduleProfileRelaunch('profile-transfer', event.sender)
          }
        )
        if (result.status === 'transferred') {
          await runBeforeProfileRelaunch(options)
          let appExit: CerudenProfileAppExit
          try {
            setActiveCerudenProfile(args.targetProfileId)
          } finally {
            // The source has already changed and its writer cannot resume.
            appExit = scheduleProfileRelaunch('profile-transfer', event.sender, 'project-moved')
          }
          return { ...result, appExit }
        }
        return result
      }
      if (args.sourceProfileId !== current.activeProfileId) {
        await store.flushPendingOrThrowAsync({ drainToStableGeneration: false })
        return transferCerudenProfileProject(args, getProfileUserDataPath())
      }
      const maintenance = await flushActiveProfileBeforeFileMutation(store)
      try {
        return transferCerudenProfileProject(args, getProfileUserDataPath())
      } finally {
        await maintenance.resume()
      }
    }
  )

  ipc.handle(
    'cerudenProfiles:findProjectProfiles',
    (
      _event,
      rawArgs: FindCerudenProfileProjectsByPathArgs
    ): FindCerudenProfileProjectsByPathResult =>
      findCerudenProfileProjectsByPath(
        findProjectsByPathArgsFromUnknown(rawArgs),
        getProfileUserDataPath()
      )
  )

  ipc.handle('cerudenProfiles:connectCurrent', (): Promise<ConnectCurrentCerudenProfileResult> =>
    cerudenAccount.connect()
  )

  ipc.handle('cerudenProfiles:cancelSignIn', (): void => cancelCerudenCloudSignIn())

  ipc.handle(
    'cerudenProfiles:createCloudLinked',
    async (
      _event,
      rawArgs?: CreateCloudLinkedCerudenProfileArgs
    ): Promise<CreateCloudLinkedCerudenProfileResult> =>
      cerudenAccount.createCloudLinked(
        createCloudLinkedProfileArgsFromUnknown(rawArgs),
        initializeProfile
      )
  )

  ipc.handle('cerudenProfiles:refreshAuth', (): Promise<RefreshCurrentCerudenProfileAuthResult> =>
    cerudenAccount.refreshAuth()
  )

  ipc.handle('cerudenProfiles:signOutCurrent', (): Promise<SignOutCurrentCerudenProfileResult> =>
    cerudenAccount.signOut()
  )

  ipc.handle(
    'cerudenProfiles:selectOrg',
    async (_event, rawArgs: SelectCerudenProfileOrgArgs): Promise<SelectCerudenProfileOrgResult> =>
      cerudenAccount.selectOrg(orgIdFromUnknown(rawArgs))
  )

  ipc.handle(
    'cerudenProfiles:openCloudConsole',
    async (_event, rawArgs: unknown): Promise<CerudenCloudConsoleOpenResult> => {
      const section =
        typeof rawArgs === 'object' && rawArgs !== null && 'section' in rawArgs
          ? rawArgs.section
          : undefined
      if (!isCerudenCloudConsoleSection(section)) {
        return { status: 'failed', error: 'invalid_ceruden_cloud_console_section' }
      }
      return cerudenAccount.openConsole(section)
    }
  )
}
