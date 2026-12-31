// Exclusive hard links arbitrate stop versus cancel; cancel cannot succeed once dispatch wins.
import { linkSync, rmSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { writeDurableSecureJsonFile } from '../../../../shared/secure-storage/secure-file'
import {
  CerudendManagedStopDecisionSchema,
  CerudendManagedStopRequestSchema,
  type CerudendManagedStopDecision,
  type CerudendManagedStopRequest
} from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stop-request'
import { cerudendStopReceiptPath, readCerudendStopReceipt } from './cerudend-completed-stop-receipt'
import { hasErrorCode } from '../../../daemon/endpoint/identity/daemon-process-inspection'

type CerudendManagedStopDecisionValue = CerudendManagedStopDecision['decision']

export function readCerudendManagedStopDecision(
  request: CerudendManagedStopRequest
): CerudendManagedStopDecisionValue | null {
  return (
    readCerudendStopReceipt(request, 'decision', CerudendManagedStopDecisionSchema)?.decision ??
    null
  )
}

export function claimCerudendManagedStopDecision(
  input: CerudendManagedStopRequest,
  decision: CerudendManagedStopDecisionValue
): CerudendManagedStopDecisionValue
export function claimCerudendManagedStopDecision(
  input: CerudendManagedStopRequest,
  decision: CerudendManagedStopDecisionValue,
  mayClaim: () => boolean
): CerudendManagedStopDecisionValue | null
export function claimCerudendManagedStopDecision(
  input: CerudendManagedStopRequest,
  decision: CerudendManagedStopDecisionValue,
  mayClaim?: () => boolean
): CerudendManagedStopDecisionValue | null {
  const request = CerudendManagedStopRequestSchema.parse(input)
  const path = cerudendStopReceiptPath(request, 'decision')
  const staged = `${path}.${process.pid}.${randomUUID()}.staged`
  const record: CerudendManagedStopDecision = {
    schemaVersion: 1,
    kind: 'cerudend_managed_stop_decision',
    request,
    decision
  }
  if (!writeDurableSecureJsonFile(staged, record)) {
    rmSync(staged, { force: true })
    throw new Error('cerudend_managed_stop_decision_permissions_unconfirmed')
  }
  try {
    const canClaim = mayClaim?.() ?? true
    if (canClaim) {
      try {
        linkSync(staged, path)
        return decision
      } catch (error) {
        if (!hasErrorCode(error, 'EEXIST')) {
          throw error
        }
      }
    }
    // Expiration prevents a new claim. A committed decision still owns the stop.
    const standing = readCerudendManagedStopDecision(request)
    if (!standing && canClaim) {
      throw new Error('cerudend_managed_stop_decision_unverifiable')
    }
    return standing
  } finally {
    try {
      rmSync(staged, { force: true })
    } catch (error) {
      console.warn('[cerudend] could not remove staged managed-stop decision:', error)
    }
  }
}
