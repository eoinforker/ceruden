// Lost stop answers are unverifiable; only confirmed exit or cancellation releases the fence.
import { isUnconfirmedSshCommandTermination } from '../../ssh/remote-exec/remote-exec-command'
import {
  cancelRemoteCerudendManagedStop,
  completeRemoteCerudendManagedStop,
  CerudendManagedStopDispatchExpiredError
} from './cerudend-managed-remote-stop'
import type { CerudendSlotOptions } from '../activation/cerudend-recovery-slot'
import type {
  CerudendDaemonRetirementVerdict,
  CerudendManagedStopRequest
} from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stop-request'
import { errorMessage } from '../../../shared/errors/error-message'

type CerudendDecommissionStopSettlement =
  | { state: 'exited'; retirement: CerudendDaemonRetirementVerdict }
  /** Confirmed cancellation leaves the incumbent serving. */
  | { state: 'withdrawn'; verdict: 'live' | 'unverifiable'; reason: string }
  /** Stop underway or unconfirmed; retain the fence. */
  | { state: 'unsettled'; verdict: 'live' | 'unverifiable'; reason: string }

export async function settleCerudendDecommissionStop(
  options: CerudendSlotOptions,
  request: CerudendManagedStopRequest,
  stillFenced?: () => boolean
): Promise<CerudendDecommissionStopSettlement> {
  let verdict: 'live' | 'unverifiable'
  let reason: string
  try {
    const completion = await completeRemoteCerudendManagedStop(options, request, stillFenced)
    if (completion.verdict === 'exited') {
      // A completion without a recorded outcome proves exit but not retirement.
      return { state: 'exited', retirement: completion.retirement ?? 'unverifiable' }
    }
    verdict = completion.verdict
    reason = `cerudend ${request.version} did not exit (${completion.verdict}).`
  } catch (error) {
    if (error instanceof CerudendManagedStopDispatchExpiredError) {
      return { state: 'withdrawn', verdict: 'unverifiable', reason: error.message }
    }
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    verdict = 'unverifiable'
    reason = `The host gave no verifiable stop verdict: ${errorMessage(error)}`
  }
  try {
    const cancellation = await cancelRemoteCerudendManagedStop(options, request)
    if (cancellation.outcome === 'canceled') {
      return {
        state: 'withdrawn',
        verdict,
        reason: `${reason} The stop request was withdrawn; cerudend keeps serving.`
      }
    }
    return {
      state: 'unsettled',
      verdict: 'live',
      reason: `${reason} cerudend already acted on the request and is still stopping.`
    }
  } catch (error) {
    if (isUnconfirmedSshCommandTermination(error)) {
      throw error
    }
    return {
      state: 'unsettled',
      verdict: 'unverifiable',
      reason: `${reason} Withdrawing the request gave no verifiable answer: ${errorMessage(error)}`
    }
  }
}

/** Completion can publish. Recovery first arbitrates with the listener over an unclaimed intent. */
export async function recoverFencedCerudendStop(
  options: CerudendSlotOptions,
  request: CerudendManagedStopRequest
): Promise<CerudendDecommissionStopSettlement> {
  const cancellation = await cancelRemoteCerudendManagedStop(options, request)
  return cancellation.outcome === 'canceled'
    ? { state: 'withdrawn', verdict: 'live', reason: 'The unclaimed stop was withdrawn.' }
    : settleCerudendDecommissionStop(options, request)
}
