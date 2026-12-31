/** Check snapshot room before stopping a serving incumbent (#30491). */
import { cerudendRemoteBaseDir } from '../install/cerudend-remote-windows-node'
import { execCerudendRemoteOr } from '../install/cerudend-remote-runtime-control'
import {
  CERUDEND_STATE_SNAPSHOT_DIR,
  type CerudendActivationRecord
} from '../activation/cerudend-activation-record'
import {
  cerudendSnapshotShortfallKb,
  cerudendSnapshotShortfallMessage,
  cerudendSnapshotSpaceCommand,
  parseCerudendSnapshotSpace
} from './cerudend-state-snapshot-space'
import { joinRemotePath } from '../../ssh/remote-host/ssh-remote-platform'
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import type { CerudendSlotOptions } from '../activation/cerudend-recovery-slot'

export const CERUDEND_SNAPSHOT_SPACE_INSUFFICIENT_CODE = 'cerudend_snapshot_space_insufficient'

export function cerudendSnapshotsRoot(
  options: Pick<CerudendSlotOptions, 'host' | 'remoteHome'>
): string {
  return joinRemotePath(
    options.host,
    cerudendRemoteBaseDir(options.host, options.remoteHome),
    CERUDEND_STATE_SNAPSHOT_DIR
  )
}

/** Unknown room proceeds to authoritative capture; return a refusal only for proven insufficient space. */
export async function cerudendSnapshotRoomRefusal(
  options: CerudendSlotOptions,
  record: CerudendActivationRecord,
  fullVersion: string
): Promise<string | null> {
  const baseDir = cerudendRemoteBaseDir(options.host, options.remoteHome)
  const command = cerudendSnapshotSpaceCommand(
    options.host,
    options.userDataDir,
    cerudendSnapshotsRoot(options),
    baseDir,
    record.snapshot ? [record.snapshot.dirName] : []
  )
  if (!command) {
    return null
  }
  const space = parseCerudendSnapshotSpace(await measureRoom(options, command))
  const shortfall = cerudendSnapshotShortfallKb(space)
  return space && shortfall !== null
    ? cerudendSnapshotShortfallMessage(space, shortfall, {
        userDataDir: options.userDataDir,
        baseDir,
        fullVersion,
        active: record.active
      })
    : null
}

async function measureRoom(options: CerudendSlotOptions, command: string): Promise<string> {
  try {
    return await execCerudendRemoteOr(options, command)
  } catch (error) {
    // Unconfirmed read-only cleanup leaves room unknown; capture decides, unless caller cancelled.
    if (isUnconfirmedSshCommandTermination(error) && !options.signal?.aborted) {
      return ''
    }
    throw error
  }
}
