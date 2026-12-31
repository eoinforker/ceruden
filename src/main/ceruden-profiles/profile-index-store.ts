import {
  restoreAgentCliLocks,
  clearPendingAgentCliLocks
} from './cloud-auth/profile-agent-cli-lock'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'
import { writeRollingFileBackup } from '../filesystem/rolling-file-backup'
import {
  bestEffortFsyncDirectorySync,
  fsyncFileSync
} from '../../shared/secure-storage/secure-file'
import {
  createDefaultLocalCerudenProfile,
  DEFAULT_LOCAL_CERUDEN_PROFILE_ID,
  DEFAULT_LOCAL_CERUDEN_PROFILE_NAME,
  CERUDEN_PROFILE_INDEX_SCHEMA_VERSION,
  type CreateLocalCerudenProfileArgs,
  type CreateLocalCerudenProfileResult,
  type CerudenProfileIndex,
  type CerudenProfileListState,
  type CerudenProfileSummary
} from '../../shared/ceruden-profiles/ceruden-profiles'
import {
  getCerudenProfileDataFile,
  getCerudenProfileDirectory,
  getCerudenProfileIndexPath,
  getCerudenProfileStateDatabaseFile,
  hasCerudenProfileStateDatabase,
  getProfileUserDataPath
} from './profile-storage-paths'
import { copyLegacyStateToProfile } from './storage/profile-legacy-state-import'
import { supersedeCloudConnectAttempts } from './cloud-auth/profile-cloud-connect-attempts'
import { observeActiveTeamProfile } from './cloud-auth/active-team-capabilities'
import { profileStateJsonExportPaths } from '../persistence/profile-state/legacy-json/profile-state-export-path'
import { hasProfileStateAuthorityMarker } from '../persistence/profile-state/database/profile-state-authority-marker'
import { profileStateDatabaseBackups } from '../persistence/profile-state/backup/profile-state-backup-path'
import { normalizeProfileIndex, sanitizeProfileName } from './profile-index-schema'

export type ActiveCerudenProfileState = {
  index: CerudenProfileIndex
  profile: CerudenProfileSummary
  dataFile: string
  stateDatabaseFile: string
  profileDirectory: string
}

function readProfileIndexFile(indexPath: string): CerudenProfileIndex | null {
  try {
    const index = normalizeProfileIndex(JSON.parse(readFileSync(indexPath, 'utf-8')))
    return index
  } catch {
    return null
  }
}

type OwnedProfileIndexState = {
  indexPath: string
  index: CerudenProfileIndex | null
  ensuredProfileId: string | null
}

let owned: OwnedProfileIndexState | null = null

export function ownProfileIndexInThisProcess(userDataPath: string): void {
  owned = {
    indexPath: getCerudenProfileIndexPath(userDataPath),
    index: null,
    ensuredProfileId: null
  }
}

export function releaseProfileIndexInThisProcess(): void {
  owned = null
}

function getOwnedState(indexPath: string): OwnedProfileIndexState | null {
  return owned !== null && owned.indexPath === indexPath ? owned : null
}

/** Read-only connector previews must not initialize or repair a server profile. */
export async function readActiveProfileCloud(userDataPath: string) {
  const path = getCerudenProfileIndexPath(userDataPath)
  const ownedIndex = getOwnedState(path)?.index
  if (ownedIndex) {
    return getActiveProfile(ownedIndex).cloud
  }
  const read = (file: string) =>
    readFile(file, 'utf8')
      .then((json) => normalizeProfileIndex(JSON.parse(json)))
      .catch(() => null)
  const index = (await read(path)) ?? (await read(`${path}.bak`))
  return index ? getActiveProfile(index).cloud : undefined
}

export function readProfileIndex(indexPath: string): CerudenProfileIndex | null {
  const ownedState = getOwnedState(indexPath)
  if (ownedState?.index) {
    return ownedState.index
  }
  // Recover from backup rather than orphan other profiles by resetting a corrupt index.
  const index = readProfileIndexFile(indexPath) ?? readProfileIndexFile(`${indexPath}.bak`)
  restoreAgentCliLocks(indexPath, index)
  if (ownedState && index) {
    ownedState.index = index
  }
  return index
}

function readExistingProfileIndex(indexPath: string): CerudenProfileIndex | null {
  const index = readProfileIndex(indexPath)
  if (!index && (existsSync(indexPath) || existsSync(`${indexPath}.bak`))) {
    throw new Error(`Could not read active profile index ${indexPath}`)
  }
  return index
}

export function writeProfileIndex(indexPath: string, index: CerudenProfileIndex): void {
  const ownedState = getOwnedState(indexPath)
  mkdirSync(dirname(indexPath), { recursive: true })
  // Never replace the recovery backup with a corrupt primary index.
  if (existsSync(indexPath) && readProfileIndexFile(indexPath)) {
    try {
      writeRollingFileBackup(indexPath, `${indexPath}.bak`)
    } catch {
      // Backup failure must not block the primary write.
    }
  }
  const tmpPath = `${indexPath}.tmp`
  writeFileSync(tmpPath, JSON.stringify(index, null, 2), 'utf-8')
  fsyncFileSync(tmpPath)
  renameSync(tmpPath, indexPath)
  clearPendingAgentCliLocks(indexPath)
  if (ownedState) {
    ownedState.index = index
  }
  const active = index.profiles.find((profile) => profile.id === index.activeProfileId)
  if (active) {
    observeActiveTeamProfile(dirname(indexPath), active)
  }
  bestEffortFsyncDirectorySync(dirname(indexPath))
}

function createInitialProfileIndex(now = Date.now()): CerudenProfileIndex {
  const profile = createDefaultLocalCerudenProfile(now)
  return {
    schemaVersion: CERUDEN_PROFILE_INDEX_SCHEMA_VERSION,
    activeProfileId: profile.id,
    profiles: [profile]
  }
}

export function loadOrCreateProfileIndex(userDataPath: string): CerudenProfileIndex {
  const indexPath = getCerudenProfileIndexPath(userDataPath)
  const index = readExistingProfileIndex(indexPath)
  if (index) {
    return index
  }
  const nextIndex = createInitialProfileIndex()
  writeProfileIndex(indexPath, nextIndex)
  return nextIndex
}

function getActiveProfile(index: CerudenProfileIndex): CerudenProfileSummary {
  return (
    index.profiles.find((profile) => profile.id === index.activeProfileId) ??
    index.profiles[0] ??
    createDefaultLocalCerudenProfile(Date.now())
  )
}

function buildActiveCerudenProfileState(
  index: CerudenProfileIndex,
  profile: CerudenProfileSummary,
  userDataPath: string
): ActiveCerudenProfileState {
  return {
    index,
    profile,
    dataFile: getCerudenProfileDataFile(profile.id, userDataPath),
    stateDatabaseFile: getCerudenProfileStateDatabaseFile(profile.id, userDataPath),
    profileDirectory: getCerudenProfileDirectory(profile.id, userDataPath)
  }
}

export function ensureActiveCerudenProfile(
  userDataPath = getProfileUserDataPath()
): ActiveCerudenProfileState {
  const indexPath = getCerudenProfileIndexPath(userDataPath)
  const ownedState = getOwnedState(indexPath)
  if (
    ownedState?.index &&
    ownedState.ensuredProfileId !== null &&
    ownedState.index.activeProfileId === ownedState.ensuredProfileId
  ) {
    const activeProfile = getActiveProfile(ownedState.index)
    if (activeProfile.id === ownedState.ensuredProfileId) {
      return buildActiveCerudenProfileState(ownedState.index, activeProfile, userDataPath)
    }
  }

  let index = readExistingProfileIndex(indexPath)
  let shouldWriteIndex = !existsSync(indexPath)

  if (!index) {
    index = createInitialProfileIndex()
    shouldWriteIndex = true
  }

  const activeProfile = getActiveProfile(index)
  if (activeProfile.id !== index.activeProfileId) {
    index = { ...index, activeProfileId: activeProfile.id }
    shouldWriteIndex = true
  }

  const profileDirectory = getCerudenProfileDirectory(activeProfile.id, userDataPath)
  mkdirSync(profileDirectory, { recursive: true })
  const profileDatabaseFile = getCerudenProfileStateDatabaseFile(activeProfile.id, userDataPath)
  const profileDataFile = getCerudenProfileDataFile(activeProfile.id, userDataPath)
  let hasRetainedProfileStateAuthority = false
  try {
    hasRetainedProfileStateAuthority =
      hasProfileStateAuthorityMarker(profileDatabaseFile) ||
      profileStateJsonExportPaths(profileDataFile).length > 0 ||
      profileStateDatabaseBackups(profileDatabaseFile).length > 0
  } catch {
    // An unreadable profile directory must never trigger a fallback copy of legacy state.
    hasRetainedProfileStateAuthority = true
  }
  if (
    activeProfile.id === DEFAULT_LOCAL_CERUDEN_PROFILE_ID &&
    !hasCerudenProfileStateDatabase(activeProfile.id, userDataPath) &&
    !hasRetainedProfileStateAuthority
  ) {
    copyLegacyStateToProfile(userDataPath, activeProfile.id)
  }

  if (shouldWriteIndex) {
    writeProfileIndex(indexPath, index)
  }

  if (ownedState) {
    ownedState.ensuredProfileId = activeProfile.id
  }

  return buildActiveCerudenProfileState(index, activeProfile, userDataPath)
}

export function getCerudenProfileListState(
  userDataPath = getProfileUserDataPath()
): CerudenProfileListState {
  const { index } = ensureActiveCerudenProfile(userDataPath)
  return {
    activeProfileId: index.activeProfileId,
    profiles: index.profiles
  }
}

export async function createLocalCerudenProfile(
  args: CreateLocalCerudenProfileArgs = {},
  userDataPath = getProfileUserDataPath(),
  initialize?: (profileId: string) => void | Promise<void>
): Promise<CreateLocalCerudenProfileResult> {
  const id = `local-${randomUUID()}`
  // Publish only initialized profiles, and read the latest index after the await.
  await initialize?.(id)
  const index = loadOrCreateProfileIndex(userDataPath)
  const now = Date.now()
  const name = sanitizeProfileName(args.name)
  const profile: CerudenProfileSummary = {
    id,
    name,
    avatar: {
      kind: 'initials',
      initials: (
        name.match(/[A-Za-z0-9]/)?.[0] ?? DEFAULT_LOCAL_CERUDEN_PROFILE_NAME[0]
      ).toUpperCase(),
      color: 'neutral'
    },
    kind: 'local',
    createdAt: now,
    updatedAt: now,
    lastOpenedAt: now
  }
  const profiles = [...index.profiles, profile]
  mkdirSync(getCerudenProfileDirectory(id, userDataPath), { recursive: true })
  writeProfileIndex(getCerudenProfileIndexPath(userDataPath), { ...index, profiles })
  return { activeProfileId: index.activeProfileId, profiles, profile }
}

export function setActiveCerudenProfile(
  profileId: string,
  userDataPath = getProfileUserDataPath()
): CerudenProfileListState {
  const index = loadOrCreateProfileIndex(userDataPath)
  const now = Date.now()
  let found = false
  const profiles = index.profiles.map((profile) => {
    if (profile.id !== profileId) {
      return profile
    }
    found = true
    return {
      ...profile,
      updatedAt: now,
      lastOpenedAt: now
    }
  })
  if (!found) {
    throw new Error('unknown_ceruden_profile')
  }
  const nextIndex: CerudenProfileIndex = {
    ...index,
    activeProfileId: profileId,
    profiles
  }
  mkdirSync(getCerudenProfileDirectory(profileId, userDataPath), { recursive: true })
  // A sign-in still in flight belongs to the profile being left.
  supersedeCloudConnectAttempts()
  writeProfileIndex(getCerudenProfileIndexPath(userDataPath), nextIndex)
  return {
    activeProfileId: nextIndex.activeProfileId,
    profiles: nextIndex.profiles
  }
}
