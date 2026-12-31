/** Unchanged state makes restoring the snapshot a no-op, so rollback is one atomic record write. Any doubt keeps record and snapshot. */
import { execCerudendRemote } from '../install/cerudend-remote-runtime-control'
import { cerudendRemoteBaseDir } from '../install/cerudend-remote-windows-node'
import {
  compareCerudendStateSnapshotCommand,
  cerudendSnapshotIsUnchanged
} from '../host-state/cerudend-state-snapshot'
import { CERUDEND_RECOVERY_CHANGED_STATE_CODE } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import { errorMessage } from '../../../shared/errors/error-message'
import { withCerudendActivationLock } from './cerudend-activation-lock'
import { withRolledBackVersion, type CerudendActivationRecord } from './cerudend-activation-record'
import {
  readCerudendActivationRecordStrict,
  writeCerudendActivationRecord
} from './cerudend-activation-record-store'
import { readCerudendActivationTransaction } from './cerudend-activation-transaction-store'
import {
  initialCerudendActivationAdmissionCommand,
  parseInitialCerudendActivationAdmission
} from './cerudend-initial-activation-admission'
import { cerudendSnapshotPath } from './cerudend-incumbent-recovery'
import type { CerudendSlotOptions } from './cerudend-recovery-slot'

export type CerudendUnchangedStateRollback =
  | { outcome: 'rolled-back'; record: CerudendActivationRecord }
  /** `retry` marks a refusal another run or a later boot may clear by itself. */
  | { outcome: 'refused'; code: string; retry: boolean; reason: string }

export async function rollBackUnchangedCerudendActivation(
  options: CerudendSlotOptions,
  input: {
    /** The unusable active slot; a record that moved on is not this caller's to roll back. */
    activeVersion: string
    /** Proves the exact predecessor and names a slot dir whose runtime can run the owner probe. */
    provePredecessor: (
      record: CerudendActivationRecord
    ) => Promise<{ runtimeDir: string } | { refusal: string }>
    now?: () => Date
  }
): Promise<CerudendUnchangedStateRollback> {
  const refuse = (code: string, reason: string, retry = false): CerudendUnchangedStateRollback => ({
    outcome: 'refused',
    code,
    retry,
    reason
  })
  try {
    return await withCerudendActivationLock<CerudendUnchangedStateRollback>(
      options,
      async () => {
        if (await readCerudendActivationTransaction(options)) {
          return refuse(
            'cerudend_boot_rollback_transaction_pending',
            'An interrupted activation must be reconciled first.',
            true
          )
        }
        const record = await readCerudendActivationRecordStrict(options)
        if (record.active !== input.activeVersion) {
          return refuse(
            'cerudend_boot_rollback_record_changed',
            'Another run changed the activation record.',
            true
          )
        }
        if (!record.snapshot) {
          return refuse(
            'cerudend_boot_rollback_snapshot_missing',
            'The activation record names no pre-activation snapshot.'
          )
        }
        const predecessor = await input.provePredecessor(record)
        if ('refusal' in predecessor) {
          return refuse('cerudend_boot_rollback_no_safe_predecessor', predecessor.refusal)
        }
        const owner = parseInitialCerudendActivationAdmission(
          await execCerudendRemote(
            options,
            initialCerudendActivationAdmissionCommand(
              options.host,
              options.userDataDir,
              predecessor.runtimeDir,
              options.nodePath
            )
          )
        )
        if (owner.decision !== 'proceed') {
          return refuse(owner.code, owner.reason, true)
        }
        const snapshotDir = cerudendSnapshotPath(options, record.snapshot.dirName)
        const comparison = await execCerudendRemote(
          options,
          compareCerudendStateSnapshotCommand(
            options.host,
            options.userDataDir,
            snapshotDir,
            cerudendRemoteBaseDir(options.host, options.remoteHome)
          )
        ).catch(() => '')
        if (!cerudendSnapshotIsUnchanged(comparison)) {
          return refuse(
            CERUDEND_RECOVERY_CHANGED_STATE_CODE,
            `Profile state changed since the snapshot at ${snapshotDir} (or the comparison ` +
              'could not be made), so the previous build was not started against it. The ' +
              'snapshot is retained.'
          )
        }
        const rolledBack = withRolledBackVersion(record, (input.now ?? (() => new Date()))())
        await writeCerudendActivationRecord(options, rolledBack)
        return { outcome: 'rolled-back', record: rolledBack }
      },
      () =>
        refuse('cerudend_boot_rollback_fence_held', 'Another run holds the activation fence.', true)
    )
  } catch (error) {
    return refuse(
      'cerudend_boot_rollback_unverifiable',
      `The rollback preconditions could not be verified: ${errorMessage(error)}`
    )
  }
}
