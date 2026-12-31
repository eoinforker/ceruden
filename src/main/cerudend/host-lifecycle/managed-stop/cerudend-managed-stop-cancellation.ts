import { rmSync } from 'node:fs'
import type {
  CerudendManagedStopCancellation,
  CerudendManagedStopRequest
} from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stop-request'
import { claimCerudendManagedStopDecision } from './cerudend-managed-stop-decision'
import {
  cerudendManagedStopRequestPath,
  readCerudendManagedStopRequest
} from './cerudend-managed-stop-request'

/** Dispatched stops cannot be canceled; their completion verdict remains authoritative. */
export function cancelCerudendManagedStop(
  request: CerudendManagedStopRequest,
  standingCancellation: 'canceled' | null = null
): CerudendManagedStopCancellation['outcome'] {
  const outcome = standingCancellation ?? claimCerudendManagedStopDecision(request, 'canceled')
  if (outcome === 'canceled') {
    withdrawCerudendManagedStopRequest(request)
  }
  return outcome
}

export function withdrawCerudendManagedStopRequest(request: CerudendManagedStopRequest): void {
  const path = cerudendManagedStopRequestPath(request.instance)
  try {
    if (readCerudendManagedStopRequest(path).transactionId === request.transactionId) {
      rmSync(path, { force: true })
    }
  } catch {
    // The persisted decision fences this transaction even if its request is gone.
  }
}
