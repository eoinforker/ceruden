import {
  cerudendActivationTransactionPath,
  parseCerudendActivationTransaction,
  serializeCerudendActivationTransaction,
  type CerudendActivationTransaction
} from './cerudend-activation-transaction'
import {
  readBoundedCerudendRemoteRecord,
  writeAtomicCerudendRemoteRecord
} from '../install/cerudend-remote-record-file'
import type { CerudendRemoteExecTarget } from '../install/cerudend-remote-runtime-control'
import { currentCerudendFence } from './cerudend-activation-fence-scope'

const CERUDEND_ACTIVATION_TRANSACTION_MAX_BYTES = 64 * 1024

type CerudendActivationTransactionStoreOptions = CerudendRemoteExecTarget & { remoteHome: string }

/** Only verified absence returns null; unreadable journals retain the fence. */
export async function readCerudendActivationTransaction(
  options: CerudendActivationTransactionStoreOptions
): Promise<CerudendActivationTransaction | null> {
  const read = await readBoundedCerudendRemoteRecord(
    options,
    cerudendActivationTransactionPath(options.host, options.remoteHome),
    CERUDEND_ACTIVATION_TRANSACTION_MAX_BYTES
  )
  const parsed = parseCerudendActivationTransaction(read.state === 'present' ? read.raw : null)
  if (parsed.state === 'unreadable') {
    throw new Error(`Cannot read this host's cerudend activation transaction: ${parsed.reason}`)
  }
  return parsed.state === 'ok' ? parsed.transaction : null
}

/** Stamp each write with its fence generation so release cannot delete another holder's journal. */
export function writeCerudendActivationTransaction(
  options: CerudendActivationTransactionStoreOptions,
  transaction: CerudendActivationTransaction
): Promise<void> {
  const fenceToken = currentCerudendFence()?.token
  return writeAtomicCerudendRemoteRecord(
    options,
    cerudendActivationTransactionPath(options.host, options.remoteHome),
    serializeCerudendActivationTransaction(
      fenceToken ? { ...transaction, fenceToken } : transaction
    )
  )
}
