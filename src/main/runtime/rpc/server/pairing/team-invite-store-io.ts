// Fully async disk load & atomic durable mode-0600 persistence for bot-team-invites.json.
// Uses node:fs/promises exclusively so the main process event loop incurs zero sync fs calls.
import { randomBytes } from 'node:crypto'
import { chmod, mkdir, open, readFile, rename, unlink } from 'node:fs/promises'
import { dirname } from 'node:path'
import { isUnreadableError } from '../../../../../shared/secure-storage/secure-file'
import { isMissingFileError } from './device-registry-corruption'
import {
  parseStoredTeamInvite,
  parseStoredTeamInviteMember,
  TeamInvitesFileSchema,
  type StoredTeamInvite,
  type StoredTeamInviteMember
} from './team-invite-store-schema'

const WINDOWS_RENAME_RETRY_DELAYS_MS = [50, 100, 150, 200, 250] as const

function isRetryableWindowsRenameError(error: unknown): boolean {
  const code =
    typeof error === 'object' && error !== null && 'code' in error ? error.code : undefined
  return code === 'EPERM' || code === 'EACCES' || code === 'EBUSY'
}

export async function renameWithWindowsRetry(
  sourcePath: string,
  targetPath: string,
  options?: {
    renameFn?: (from: string, to: string) => Promise<void>
    platform?: NodeJS.Platform
    retryDelaysMs?: readonly number[]
  }
): Promise<void> {
  const renameFn = options?.renameFn ?? rename
  const platform = options?.platform ?? process.platform
  const delays = options?.retryDelaysMs ?? WINDOWS_RENAME_RETRY_DELAYS_MS
  for (let attempt = 0; ; attempt += 1) {
    try {
      await renameFn(sourcePath, targetPath)
      return
    } catch (error) {
      if (
        platform !== 'win32' ||
        !isRetryableWindowsRenameError(error) ||
        attempt >= delays.length
      ) {
        throw error
      }
      await new Promise<void>((resolve) => setTimeout(resolve, delays[attempt]))
    }
  }
}

export type LoadedTeamInviteState = {
  invites: StoredTeamInvite[]
  members: StoredTeamInviteMember[]
  unparsedInvites: unknown[]
  unparsedMembers: unknown[]
  unreadable: boolean
  doubtful: boolean
}

export function emptyLoadedTeamInviteState(): LoadedTeamInviteState {
  return {
    invites: [],
    members: [],
    unparsedInvites: [],
    unparsedMembers: [],
    unreadable: false,
    doubtful: false
  }
}

export async function loadTeamInviteStoreFileAsync(
  path: string,
  now: () => number = () => Date.now()
): Promise<LoadedTeamInviteState> {
  const state = emptyLoadedTeamInviteState()
  try {
    const raw = await readFile(path, 'utf-8')
    if (process.platform !== 'win32') {
      await chmod(path, 0o600).catch(() => undefined)
    }
    const parsed = TeamInvitesFileSchema.safeParse(JSON.parse(raw))
    if (!parsed.success) {
      throw new Error('Team invites file has an unknown shape')
    }
    for (const row of parsed.data.invites) {
      const invite = parseStoredTeamInvite(row)
      if (invite) {
        state.invites.push(invite)
      } else {
        state.unparsedInvites.push(row)
      }
    }
    for (const row of parsed.data.members) {
      const member = parseStoredTeamInviteMember(row)
      if (member) {
        state.members.push(member)
      } else {
        state.unparsedMembers.push(row)
      }
    }
    if (state.unparsedInvites.length > 0 || state.unparsedMembers.length > 0) {
      state.doubtful = true
    }
  } catch (error) {
    if (isMissingFileError(error)) {
      return state
    }
    state.unreadable = isUnreadableError(error)
    state.doubtful = true
    console.error('[team-invites] Failed to read team invites:', error)
    if (!state.unreadable) {
      const quarantinePath = `${path}.corrupt-${now()}`
      try {
        await renameWithWindowsRetry(path, quarantinePath)
      } catch {
        state.unreadable = true
      }
    }
  }
  return state
}

export async function writeTeamInviteStoreFileAsync(
  path: string,
  state: Pick<LoadedTeamInviteState, 'invites' | 'members' | 'unparsedInvites' | 'unparsedMembers'>
): Promise<void> {
  const payload = JSON.stringify(
    {
      v: 1,
      invites: [...state.invites, ...state.unparsedInvites],
      members: [...state.members, ...state.unparsedMembers]
    },
    null,
    2
  )
  await mkdir(dirname(path), { recursive: true })
  const tempPath = `${path}.${process.pid}.${randomBytes(8).toString('hex')}.tmp`
  const handle = await open(tempPath, 'wx', 0o600)
  try {
    await handle.writeFile(payload, 'utf-8')
    await handle.datasync()
  } catch (error) {
    await handle.close().catch(() => undefined)
    await unlink(tempPath).catch(() => undefined)
    throw error
  }
  await handle.close()
  if (process.platform !== 'win32') {
    await chmod(tempPath, 0o600).catch(() => undefined)
  }
  try {
    await renameWithWindowsRetry(tempPath, path)
  } catch (error) {
    await unlink(tempPath).catch(() => undefined)
    throw error
  }
}
