// Journal instance-bound stop under the activation fence; refuse live/unknown terminal census and deactivate only after proven exit.
import { randomUUID } from 'node:crypto'
import type { CerudendActivationRecord } from '../activation/cerudend-activation-record'
import {
  readCerudendActivationRecord,
  writeCerudendActivationRecord
} from '../activation/cerudend-activation-record-store'
import { sameCerudendActivationRecord } from '../activation/cerudend-activation-transaction'
import { writeCerudendActivationTransaction } from '../activation/cerudend-activation-transaction-store'
import { withCerudendActivationLock } from '../activation/cerudend-activation-lock'
import { cerudendActivationFenceRefusal } from '../activation/cerudend-activation-fence-hold'
import { runFencedStop } from '../activation/cerudend-fenced-stop'
import {
  committedCerudendDecommissionRecord,
  createCerudendDecommissionTransaction,
  withCerudendDecommissionProcessExited,
  withCerudendDecommissionStopDispatched
} from '../lifecycle/cerudend-decommission-transaction'
import {
  createCerudendManagedStopRequest,
  readRemoteCerudendManagedStopTarget
} from '../lifecycle/cerudend-managed-remote-stop'
import { settleCerudendDecommissionStop } from '../lifecycle/cerudend-decommission-stop'
import type { CerudendSlotOptions } from '../activation/cerudend-recovery-slot'
import type { CerudendDecommissionResult } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-decommission'
import {
  describeCerudendLiveWork,
  CERUDEND_UPDATE_ADMISSION_FENCE_MS,
  type CerudendTerminalCensus
} from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-terminal-census'
import type { CerudendTerminalCensusRequestOptions } from '../lifecycle/cerudend-terminal-census-client'

type CerudendDecommissionOptions = CerudendSlotOptions & {
  /** Refuse if the host record changed since caller review. */
  record: CerudendActivationRecord
  /** Fresh census must prove no live or uncounted terminals. */
  census: CerudendTerminalCensus
  fencedCensus?: (options: CerudendTerminalCensusRequestOptions) => Promise<CerudendTerminalCensus>
  now?: () => Date
}

type Refusal = Extract<CerudendDecommissionResult, { outcome: 'refused' }>

function refuse(verdict: Refusal['verdict'], code: string, reason: string): Refusal {
  return { outcome: 'refused', verdict, code, reason }
}

function censusRefusal(census: CerudendTerminalCensus): Refusal | null {
  if (census.liveSessions === null) {
    return refuse(
      'unverifiable',
      'cerudend_decommission_census_unavailable',
      'The terminal daemon did not answer a session count, so decommissioning could end ' +
        'running work. Retry when the host answers.'
    )
  }
  if (census.liveSessions > 0) {
    return refuse(
      'live',
      'cerudend_decommission_terminals_running',
      `This host still has ${describeCerudendLiveWork(census.liveSessions, census.liveRelays)}. ` +
        'Close them before decommissioning the server.'
    )
  }
  return null
}

export async function decommissionRemoteCerudend(
  options: CerudendDecommissionOptions
): Promise<CerudendDecommissionResult> {
  const now = options.now ?? ((): Date => new Date())
  return withCerudendActivationLock(
    options,
    async (lock) => {
      const record = await readCerudendActivationRecord(options)
      if (!sameCerudendActivationRecord(record, options.record)) {
        return refuse(
          'unverifiable',
          'cerudend_decommission_record_changed',
          'The host activation record changed since it was reviewed. Refresh and try again.'
        )
      }
      const activeVersion = record.active
      if (!activeVersion) {
        return refuse(
          'unverifiable',
          'cerudend_decommission_nothing_active',
          'No cerudend version is active on this host, so there is nothing to decommission.'
        )
      }
      const census = censusRefusal(options.census)
      if (census) {
        return census
      }
      const target = await readRemoteCerudendManagedStopTarget(options, activeVersion)
      if (target.state === 'refused') {
        return refuse(target.verdict, target.code, target.reason)
      }

      let transaction = createCerudendDecommissionTransaction({
        transactionId: randomUUID(),
        recordBefore: { ...record, active: activeVersion },
        now: now()
      })
      const prepared = transaction
      const prepare = () => writeCerudendActivationTransaction(options, prepared)
      const stale = (): Refusal =>
        refuse(
          'unverifiable',
          'cerudend_decommission_census_stale',
          'The terminal count may have gone stale before stopping the server. Retry when ready.'
        )
      const dispatch = async (admissionDeadline?: number, stillFenced?: () => boolean) => {
        lock.retainOnError()
        const stopRequest = createCerudendManagedStopRequest(
          target.context,
          transaction.transactionId,
          admissionDeadline
        )
        // Persist the exact request before the command may deliver it.
        transaction = withCerudendDecommissionStopDispatched(prepared, stopRequest, now())
        await writeCerudendActivationTransaction(options, transaction)
        if (stillFenced && !stillFenced()) {
          await prepare()
          return { state: 'stale' as const }
        }
        return settleCerudendDecommissionStop(options, stopRequest, stillFenced)
      }
      let settlement: Awaited<ReturnType<typeof dispatch>>
      const count = options.fencedCensus
      if (target.fencedManagedStop && count) {
        const fenced = await runFencedStop({
          admissionFenceId: transaction.transactionId,
          recountCensus: (admissionFenceId) =>
            count({ admissionFenceId, closeAdmissionForMs: CERUDEND_UPDATE_ADMISSION_FENCE_MS }),
          releaseIncumbentAdmission: async (admissionFenceId) => {
            await count({ admissionFenceId, closeAdmissionForMs: 0 })
          },
          now: () => now().getTime(),
          refuse: (recount) => censusRefusal(recount) ?? fencedCensusRefusal(recount),
          prepare,
          stale,
          stop: (stillFenced, deadline) => dispatch(deadline, stillFenced),
          stopMayHaveBeenSent: (result) => result.state === 'unsettled' || result.state === 'exited'
        })
        if ('refused' in fenced) {
          return fenced.refused
        }
        settlement = fenced.stopped
      } else {
        await prepare()
        settlement = await dispatch()
      }
      if (settlement.state === 'stale') {
        return stale()
      }
      if (settlement.state === 'withdrawn') {
        return refuse(settlement.verdict, 'cerudend_decommission_stop_withdrawn', settlement.reason)
      }
      if (settlement.state === 'unsettled') {
        lock.retain()
        return refuse(settlement.verdict, 'cerudend_decommission_stop_unsettled', settlement.reason)
      }
      transaction = withCerudendDecommissionProcessExited(transaction, now())
      await writeCerudendActivationTransaction(options, transaction)
      await writeCerudendActivationRecord(options, committedCerudendDecommissionRecord(transaction))
      return {
        outcome: 'decommissioned',
        version: activeVersion,
        retirement: settlement.retirement
      }
    },
    async () => {
      const refusal = await cerudendActivationFenceRefusal(options, 'stop')
      return refuse('unverifiable', refusal.code, refusal.reason)
    }
  )
}

function fencedCensusRefusal(census: CerudendTerminalCensus): Refusal | null {
  if (!census.admissionClosedUntil || census.chatSessions == null) {
    return refuse(
      'unverifiable',
      'cerudend_decommission_census_unavailable',
      'The server could not fence new launches and count live work. Retry when the host answers.'
    )
  }
  if (census.chatSessions > 0) {
    return refuse(
      'live',
      'cerudend_decommission_chats_running',
      'Chats are still running on this host. Close them before decommissioning the server.'
    )
  }
  return null
}
