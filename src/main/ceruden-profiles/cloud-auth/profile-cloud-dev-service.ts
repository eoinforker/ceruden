import type {
  CreateCloudLinkedCerudenProfileArgs,
  CerudenProfileListState
} from '../../../shared/ceruden-profiles/ceruden-profiles'
import type { ActiveCerudenProfileState } from '../profile-index-store'
import {
  createCloudLinkedCerudenProfileRecord,
  linkCerudenProfileToCloud
} from './profile-cloud-index'
import { readCloudSession, signInCloudSession } from '../cloud-session/profile-cloud-session-owner'
import { createDevCerudenCloudSession } from './profile-cloud-dev-auth'

type DevCreateProfileResult =
  | {
      status: 'created'
      list: Awaited<ReturnType<typeof createCloudLinkedCerudenProfileRecord>>
    }
  | { status: 'reconnect-required' }

type DevMutationResult =
  | {
      status: 'updated'
      list: CerudenProfileListState
    }
  | { status: 'reconnect-required' }

export function connectDevCerudenCloudProfile(
  active: ActiveCerudenProfileState,
  userDataPath: string
): CerudenProfileListState {
  const session = createDevCerudenCloudSession({ localProfileId: active.profile.id })
  signInCloudSession(active.profile.id, userDataPath, session)
  return linkCerudenProfileToCloud(
    active.profile.id,
    session.cloud,
    userDataPath,
    session.capabilities
  )
}

export async function createDevCloudLinkedCerudenProfile(
  active: ActiveCerudenProfileState,
  userDataPath: string,
  args: CreateCloudLinkedCerudenProfileArgs,
  initialize?: (profileId: string) => void | Promise<void>
): Promise<DevCreateProfileResult> {
  if (readCloudSession(active.profile.id, userDataPath).status !== 'found') {
    return { status: 'reconnect-required' }
  }
  const session = createDevCerudenCloudSession({ orgId: args.orgId })
  const list = await createCloudLinkedCerudenProfileRecord(
    session.cloud,
    { name: args.name, capabilities: session.capabilities },
    userDataPath,
    (profileId) => signInCloudSession(profileId, userDataPath, session),
    initialize
  )
  return { status: 'created', list }
}

export function refreshDevCerudenCloudProfile(
  active: ActiveCerudenProfileState,
  userDataPath: string
): DevMutationResult {
  if (
    !active.profile.cloud ||
    readCloudSession(active.profile.id, userDataPath).status !== 'found'
  ) {
    return { status: 'reconnect-required' }
  }
  const session = createDevCerudenCloudSession({
    localProfileId: active.profile.id,
    cloudProfileId: active.profile.cloud.cloudProfileId,
    orgId: active.profile.cloud.activeOrgId
  })
  signInCloudSession(active.profile.id, userDataPath, session)
  return {
    status: 'updated',
    list: linkCerudenProfileToCloud(
      active.profile.id,
      session.cloud,
      userDataPath,
      session.capabilities
    )
  }
}

export function selectDevCerudenCloudOrg(
  active: ActiveCerudenProfileState,
  userDataPath: string,
  orgId: string
): DevMutationResult {
  if (
    !active.profile.cloud ||
    readCloudSession(active.profile.id, userDataPath).status !== 'found'
  ) {
    return { status: 'reconnect-required' }
  }
  const session = createDevCerudenCloudSession({
    localProfileId: active.profile.id,
    cloudProfileId: active.profile.cloud.cloudProfileId,
    orgId
  })
  signInCloudSession(active.profile.id, userDataPath, session)
  return {
    status: 'updated',
    list: linkCerudenProfileToCloud(
      active.profile.id,
      session.cloud,
      userDataPath,
      session.capabilities
    )
  }
}
