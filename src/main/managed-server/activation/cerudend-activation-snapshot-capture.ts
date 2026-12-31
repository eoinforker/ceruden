/** Capture runs only after the incumbent's confirmed exit: a live SQLite WAL is not a backup boundary. */
import { execCerudendStateMutationOr } from '../host-state/cerudend-state-mutation-exec'
import { cerudendSnapshotsRoot } from '../host-state/cerudend-snapshot-room'
import {
  captureCerudendStateSnapshotCommand,
  parseCerudendSnapshotCapture
} from '../host-state/cerudend-state-snapshot'
import { cerudendSnapshotFailureReason } from '../host-state/cerudend-state-snapshot-space'
import { cerudendRemoteBaseDir } from '../install/cerudend-remote-windows-node'
import type { CerudendActivationRecord, CerudendStateSnapshot } from './cerudend-activation-record'
import type { CerudendActivateTransaction } from './cerudend-activation-transaction'
import { cerudendSnapshotPath } from './cerudend-incumbent-recovery'
import type { CerudendSlotOptions } from './cerudend-recovery-slot'

export type CerudendActivationSnapshotCapture =
  | { state: 'captured' | 'empty'; snapshot: CerudendStateSnapshot | null }
  | { state: 'failed'; reason: string | null }

export async function captureCerudendActivationSnapshot(
  options: CerudendSlotOptions,
  transaction: Pick<CerudendActivateTransaction, 'snapshot' | 'candidateVersion' | 'startedAt'>,
  recordBefore: CerudendActivationRecord
): Promise<CerudendActivationSnapshotCapture> {
  const { dirName } = transaction.snapshot
  const output = await execCerudendStateMutationOr(
    options,
    captureCerudendStateSnapshotCommand(
      options.host,
      options.userDataDir,
      cerudendSnapshotPath(options, dirName),
      cerudendRemoteBaseDir(options.host, options.remoteHome),
      {
        snapshotsRoot: cerudendSnapshotsRoot(options),
        keep: [dirName, ...(recordBefore.snapshot ? [recordBefore.snapshot.dirName] : [])]
      }
    ),
    'FAILED'
  )
  const state = parseCerudendSnapshotCapture(output)
  if (state === 'failed') {
    return { state, reason: cerudendSnapshotFailureReason(output) }
  }
  return {
    state,
    snapshot:
      state === 'captured'
        ? {
            dirName,
            takenBeforeVersion: transaction.candidateVersion,
            readableByVersion: recordBefore.active,
            takenAt: transaction.startedAt
          }
        : null
  }
}
