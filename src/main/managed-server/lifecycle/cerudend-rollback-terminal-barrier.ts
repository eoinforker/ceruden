// Pre-stop census can go stale; only fenced idle-daemon retirement proves snapshot replacement safe.
import {
  readRemoteCerudendManagedStopTarget,
  type CerudendManagedStopTarget
} from './cerudend-managed-remote-stop'
import { settleCerudendDecommissionStop } from './cerudend-decommission-stop'
import type { CerudendSlotOptions } from '../activation/cerudend-recovery-slot'
import type { CerudendManagedStopRequest } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stop-request'

type CerudendRollbackBarrier =
  | { state: 'retired' }
  | { state: 'withdrawn'; reason: string }
  /** Stop underway or unconfirmed; retain the fence. */
  | { state: 'unsettled'; reason: string }
  /** Exit without proof of idle terminals requires restarting the incumbent. */
  | { state: 'unproven'; reason: string }

export async function readCerudendRollbackBarrierTarget(
  options: CerudendSlotOptions,
  version: string
): Promise<CerudendManagedStopTarget> {
  const target = await readRemoteCerudendManagedStopTarget(options, version)
  return target.state === 'ready'
    ? target
    : {
        ...target,
        code: 'cerudend_rollback_terminal_barrier_unavailable',
        reason:
          `${target.reason} A rollback needs cerudend to prove no terminal runs at its stop; ` +
          'nothing was changed.'
      }
}

export async function stopIncumbentBehindTerminalBarrier(
  options: CerudendSlotOptions,
  request: CerudendManagedStopRequest,
  stillFenced: () => boolean
): Promise<CerudendRollbackBarrier> {
  const settlement = await settleCerudendDecommissionStop(options, request, stillFenced)
  if (settlement.state === 'withdrawn' || settlement.state === 'unsettled') {
    return { state: settlement.state, reason: settlement.reason }
  }
  if (settlement.retirement === 'retired') {
    return { state: 'retired' }
  }
  return {
    state: 'unproven',
    reason:
      `cerudend ${request.version} stopped, but its terminal daemon reported ` +
      `${settlement.retirement} work at the stop, so the older snapshot was not restored.`
  }
}

type CerudendRollbackBarrierRefusal = {
  outcome: 'refused' | 'failed'
  code: string
  reason: string
  retainFence: boolean
  restartIncumbent: boolean
}

/** Only retired daemons permit replacing current state with an older snapshot. */
export function rollbackBarrierRefusal(
  barrier: CerudendRollbackBarrier
): CerudendRollbackBarrierRefusal | null {
  switch (barrier.state) {
    case 'retired':
      return null
    case 'withdrawn':
      return {
        outcome: 'failed',
        code: 'cerudend_rollback_stop_withdrawn',
        reason: barrier.reason,
        retainFence: false,
        restartIncumbent: false
      }
    case 'unsettled':
      return {
        outcome: 'failed',
        code: 'cerudend_rollback_stop_incomplete',
        reason: `${barrier.reason} Nothing was restored.`,
        retainFence: true,
        restartIncumbent: false
      }
    case 'unproven':
      return {
        outcome: 'refused',
        code: 'cerudend_rollback_terminals_at_stop',
        reason: barrier.reason,
        retainFence: false,
        restartIncumbent: true
      }
  }
}
