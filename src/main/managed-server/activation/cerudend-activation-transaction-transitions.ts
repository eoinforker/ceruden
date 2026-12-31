import type { CerudendActivationRecord } from './cerudend-activation-record'
import { CERUDEND_ACTIVATION_TRANSACTION_SCHEMA_VERSION } from './cerudend-activation-transaction-schema'
import type { CerudendCandidateProcess } from './cerudend-foreground-candidate-process'
import type {
  CerudendActivateTransaction,
  CerudendRollbackTransaction
} from './cerudend-activation-transaction'

export function createCerudendActivationTransaction(options: {
  transactionId: string
  candidateVersion: string
  appVersion?: string
  recordBefore: CerudendActivationRecord
  snapshotDirName: string
  now: Date
}): CerudendActivateTransaction {
  const timestamp = options.now.toISOString()
  return {
    schemaVersion: CERUDEND_ACTIVATION_TRANSACTION_SCHEMA_VERSION,
    transactionId: options.transactionId,
    operation: 'activate',
    phase: 'prepared',
    startedAt: timestamp,
    updatedAt: timestamp,
    candidateVersion: options.candidateVersion,
    candidateAppVersion: options.appVersion ?? null,
    recordBefore: options.recordBefore,
    recordAfter: null,
    snapshot: { dirName: options.snapshotDirName, state: 'pending' }
  }
}

export function withCerudendActivationIncumbentStopped(
  transaction: CerudendActivateTransaction,
  now: Date
): CerudendActivateTransaction {
  return {
    ...transaction,
    phase: 'incumbent-stopped',
    updatedAt: now.toISOString()
  }
}

export function withCerudendActivationSnapshot(
  transaction: CerudendActivateTransaction,
  state: 'captured' | 'empty',
  now: Date
): CerudendActivateTransaction {
  return {
    ...transaction,
    phase: 'snapshot-captured',
    updatedAt: now.toISOString(),
    snapshot: { dirName: transaction.snapshot.dirName, state }
  }
}

export function withCerudendActivationCandidateProcess(
  transaction: CerudendActivateTransaction,
  candidateProcess: CerudendCandidateProcess,
  now: Date
): CerudendActivateTransaction {
  return { ...transaction, updatedAt: now.toISOString(), candidateProcess }
}

export function withCerudendActivationCandidateReady(
  transaction: CerudendActivateTransaction,
  recordAfter: CerudendActivationRecord,
  now: Date
): CerudendActivateTransaction {
  return {
    ...transaction,
    phase: 'candidate-ready',
    updatedAt: now.toISOString(),
    recordAfter
  }
}

export function createCerudendRollbackTransaction(options: {
  transactionId: string
  incumbentVersion: string
  targetVersion: string
  recordBefore: CerudendActivationRecord
  recordAfter: CerudendActivationRecord
  rescueDirName: string
  now: Date
}): CerudendRollbackTransaction {
  const timestamp = options.now.toISOString()
  return {
    schemaVersion: CERUDEND_ACTIVATION_TRANSACTION_SCHEMA_VERSION,
    transactionId: options.transactionId,
    operation: 'rollback',
    phase: 'prepared',
    startedAt: timestamp,
    updatedAt: timestamp,
    incumbentVersion: options.incumbentVersion,
    targetVersion: options.targetVersion,
    recordBefore: options.recordBefore,
    recordAfter: options.recordAfter,
    rescue: { dirName: options.rescueDirName, state: 'pending' }
  }
}

export function withCerudendRollbackPhase(
  { stopRequest: _stopRequest, ...transaction }: CerudendRollbackTransaction,
  phase: 'incumbent-stopped' | 'rollback-state-restored' | 'target-ready',
  now: Date
): CerudendRollbackTransaction {
  return { ...transaction, phase, updatedAt: now.toISOString() }
}

export function withCerudendRollbackRescue(
  transaction: CerudendRollbackTransaction,
  state: 'captured' | 'empty',
  now: Date
): CerudendRollbackTransaction {
  return {
    ...transaction,
    phase: 'rescue-captured',
    updatedAt: now.toISOString(),
    rescue: { dirName: transaction.rescue.dirName, state }
  }
}
