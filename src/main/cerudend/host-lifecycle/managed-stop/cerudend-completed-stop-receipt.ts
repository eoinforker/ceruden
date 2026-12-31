import { lstatSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { z } from 'zod'
import { readNodeFileSyncWithinLimit } from '../../../../shared/file-content/node-bounded-file-reader'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import { hasErrorCode } from '../../../daemon/endpoint/identity/daemon-process-inspection'
import {
  CERUDEND_STOP_RECEIPTS_DIRNAME,
  CerudendCompletedStopReceiptSchema,
  CerudendManagedStopRequestSchema,
  CerudendDaemonRetirementRecordSchema,
  cerudendManagedStopRequestKey,
  type CerudendCompletedStopReceipt,
  type CerudendDaemonRetirementRecord,
  type CerudendManagedStopRequest
} from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stop-request'

const RECEIPT_MAX_BYTES = 64 * 1024

type ReceiptKind = 'completed' | 'retirement' | 'decision'

export function cerudendStopReceiptPath(
  request: CerudendManagedStopRequest,
  kind: ReceiptKind
): string {
  const { transactionId, instance } = CerudendManagedStopRequestSchema.parse(request)
  const suffix = kind === 'completed' ? '' : `.${kind}`
  return join(
    dirname(instance.lockPath),
    CERUDEND_STOP_RECEIPTS_DIRNAME,
    `${transactionId}${suffix}.json`
  )
}

/** Absent returns null; mismatched request receipts throw. */
export function readCerudendStopReceipt<T extends { request: CerudendManagedStopRequest }>(
  request: CerudendManagedStopRequest,
  kind: ReceiptKind,
  schema: z.ZodType<T>
): T | null {
  const path = cerudendStopReceiptPath(request, kind)
  try {
    if (!lstatSync(path).isFile()) {
      throw new Error('cerudend_stop_receipt_unverifiable')
    }
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return null
    }
    throw error
  }
  const receipt = schema.parse(
    JSON.parse(readNodeFileSyncWithinLimit(path, RECEIPT_MAX_BYTES).buffer.toString('utf8'))
  )
  if (cerudendManagedStopRequestKey(receipt.request) !== cerudendManagedStopRequestKey(request)) {
    throw new Error('cerudend_stop_receipt_mismatch')
  }
  return receipt
}

function writeReceipt(
  request: CerudendManagedStopRequest,
  kind: ReceiptKind,
  receipt: unknown
): void {
  if (!writeDurableSecureJsonFile(cerudendStopReceiptPath(request, kind), receipt)) {
    throw new Error('cerudend_stop_receipt_permissions_unconfirmed')
  }
}

export function readCerudendCompletedStopReceipt(
  request: CerudendManagedStopRequest
): CerudendCompletedStopReceipt | null {
  return readCerudendStopReceipt(request, 'completed', CerudendCompletedStopReceiptSchema)
}

/** Persist only after proven exit and fsync even existing receipts.
 * Missing retirement records remain unverifiable. */
export function persistCerudendCompletedStopReceipt(
  request: CerudendManagedStopRequest,
  exitedAt: Date
): CerudendCompletedStopReceipt {
  const parsed = CerudendManagedStopRequestSchema.parse(request)
  const retirement = parsed.retireIdleDaemon
    ? (readCerudendDaemonRetirementRecord(parsed)?.retirement ?? 'unverifiable')
    : undefined
  const receipt = readCerudendCompletedStopReceipt(parsed) ?? {
    schemaVersion: 1 as const,
    kind: 'cerudend_managed_stop_completed' as const,
    request: parsed,
    exitedAt: exitedAt.toISOString(),
    ...(retirement ? { retirement } : {})
  }
  writeReceipt(parsed, 'completed', receipt)
  return receipt
}

export function readCerudendDaemonRetirementRecord(
  request: CerudendManagedStopRequest
): CerudendDaemonRetirementRecord | null {
  return readCerudendStopReceipt(request, 'retirement', CerudendDaemonRetirementRecordSchema)
}

export function persistCerudendDaemonRetirementRecord(
  request: CerudendManagedStopRequest,
  outcome: Pick<CerudendDaemonRetirementRecord, 'retirement' | 'liveSessions' | 'reason'>
): void {
  writeReceipt(request, 'retirement', {
    schemaVersion: 1,
    kind: 'cerudend_managed_stop_retirement',
    request: CerudendManagedStopRequestSchema.parse(request),
    // Name fields explicitly; extra in-process fields would fail the strict schema.
    retirement: outcome.retirement,
    liveSessions: outcome.liveSessions,
    reason: outcome.reason
  })
}
