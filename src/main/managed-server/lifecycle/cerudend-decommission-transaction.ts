// Only process-exited may commit; dispatched phases nest under prepared for released readers.
import {
  serializeCerudendActivationRecord,
  withDeactivatedVersion,
  withDeactivatedVersionCommitted,
  type CerudendActivationRecord
} from '../activation/cerudend-activation-record'
import { CERUDEND_ACTIVATION_TRANSACTION_SCHEMA_VERSION } from '../activation/cerudend-activation-transaction-schema'
import type { CerudendManagedStopRequest } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stop-request'

export type CerudendDecommissionTransaction = {
  schemaVersion: typeof CERUDEND_ACTIVATION_TRANSACTION_SCHEMA_VERSION
  transactionId: string
  operation: 'decommission'
  phase: 'prepared' | 'stop-dispatched' | 'process-exited'
  startedAt: string
  updatedAt: string
  activeVersion: string
  recordBefore: CerudendActivationRecord
  recordAfter: CerudendActivationRecord
  request: CerudendManagedStopRequest | null
}

/** Released desktops drop this field. */
type CerudendDecommissionDispatch = {
  phase: 'stop-dispatched' | 'process-exited'
  request: CerudendManagedStopRequest
}

type CerudendDecommissionJournal = Omit<CerudendDecommissionTransaction, 'phase' | 'request'> & {
  phase: 'prepared'
  request: null
  dispatched?: CerudendDecommissionDispatch
}

export type CerudendDecommissionRecoveryPlan =
  | { action: 'confirm-decommissioned'; version: string; record: CerudendActivationRecord | null }
  /** Completion or cancellation must settle a possibly delivered request. */
  | { action: 'resume-stop'; request: CerudendManagedStopRequest; record: CerudendActivationRecord }
  | { action: 'keep-serving'; version: string }

export function createCerudendDecommissionTransaction(options: {
  transactionId: string
  recordBefore: CerudendActivationRecord & { active: string }
  now: Date
}): CerudendDecommissionTransaction {
  const timestamp = options.now.toISOString()
  return {
    schemaVersion: CERUDEND_ACTIVATION_TRANSACTION_SCHEMA_VERSION,
    transactionId: options.transactionId,
    operation: 'decommission',
    phase: 'prepared',
    startedAt: timestamp,
    updatedAt: timestamp,
    activeVersion: options.recordBefore.active,
    recordBefore: options.recordBefore,
    recordAfter: withDeactivatedVersion(options.recordBefore),
    request: null
  }
}

export function withCerudendDecommissionStopDispatched(
  transaction: CerudendDecommissionTransaction,
  request: CerudendManagedStopRequest,
  now: Date
): CerudendDecommissionTransaction {
  return { ...transaction, phase: 'stop-dispatched', updatedAt: now.toISOString(), request }
}

export function withCerudendDecommissionProcessExited(
  transaction: CerudendDecommissionTransaction,
  now: Date
): CerudendDecommissionTransaction {
  return { ...transaction, phase: 'process-exited', updatedAt: now.toISOString() }
}

/** Keep top-level prepared so released readers relaunch the recorded build instead of downgrading.
 * Their parser drops dispatched; their completed-stop path loses activeAppVersion protection. */
export function cerudendDecommissionJournal(
  transaction: CerudendDecommissionTransaction
): CerudendDecommissionJournal {
  const { phase, request, ...rest } = transaction
  return phase === 'prepared' || !request
    ? { ...rest, phase: 'prepared', request: null }
    : { ...rest, phase: 'prepared', request: null, dispatched: { phase, request } }
}

export function cerudendDecommissionTransactionDefect(
  transaction: CerudendDecommissionTransaction
): string | null {
  if (transaction.recordBefore.active !== transaction.activeVersion) {
    return 'decommission version does not match recordBefore'
  }
  if (
    serializeCerudendActivationRecord(transaction.recordAfter) !==
    serializeCerudendActivationRecord(withDeactivatedVersion(transaction.recordBefore))
  ) {
    return 'recordAfter is not the deactivated recordBefore'
  }
  if (transaction.request && transaction.request.version !== transaction.activeVersion) {
    return 'stop request names another version'
  }
  return null
}

export function planCerudendDecommissionRecovery(
  transaction: CerudendDecommissionTransaction,
  committed: boolean
): CerudendDecommissionRecoveryPlan {
  if (committed) {
    return { action: 'confirm-decommissioned', version: transaction.activeVersion, record: null }
  }
  if (transaction.phase === 'process-exited') {
    return {
      action: 'confirm-decommissioned',
      version: transaction.activeVersion,
      record: committedCerudendDecommissionRecord(transaction)
    }
  }
  if (transaction.phase === 'stop-dispatched' && transaction.request) {
    return {
      action: 'resume-stop',
      request: transaction.request,
      record: committedCerudendDecommissionRecord(transaction)
    }
  }
  return { action: 'keep-serving', version: transaction.activeVersion }
}

/** Preserve advisory fields alongside the journaled recordAfter. */
export function committedCerudendDecommissionRecord(
  transaction: CerudendDecommissionTransaction
): CerudendActivationRecord {
  return withDeactivatedVersionCommitted(transaction.recordBefore)
}
