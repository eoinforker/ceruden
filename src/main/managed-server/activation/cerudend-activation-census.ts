/** Which census an activation may plan on, and when it asks the candidate which daemons are alive. */
import type { CerudendDeployOptions } from '../install/cerudend-remote-deploy'
import type { CerudendActivationRecord } from './cerudend-activation-record'
import { planCerudendUpdate, type CerudendUpdateForce } from './cerudend-update-plan'
import {
  isAnsweredCerudendTerminalCensus,
  type CerudendTerminalCensus,
  UNVERIFIABLE_CERUDEND_TERMINAL_CENSUS
} from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-terminal-census'
import {
  censusNeedsHostDaemonProtocols,
  CURRENT_CERUDEND_DAEMON_PROTOCOL
} from './cerudend-daemon-protocol-crossing'

export type CerudendUpdatePlan = ReturnType<typeof planCerudendUpdate>

export function countedLockedRecord(
  options: Pick<CerudendDeployOptions, 'censusRecord'>,
  record: CerudendActivationRecord
): boolean {
  const counted = options.censusRecord
  return (
    !counted || (counted.active === record.active && counted.activatedAt === record.activatedAt)
  )
}

/** A census of another incumbent cannot authorize stopping this one. */
export function censusForLockedRecord(
  options: Pick<CerudendDeployOptions, 'censusRecord' | 'census'>,
  record: CerudendActivationRecord
): CerudendTerminalCensus {
  return countedLockedRecord(options, record)
    ? options.census
    : UNVERIFIABLE_CERUDEND_TERMINAL_CENSUS
}

/** Old hosts cannot name mixed generations, nor a dead daemon count sessions; the candidate can. */
export function asksCandidateForLiveDaemons(
  census: CerudendTerminalCensus,
  force: CerudendUpdateForce | undefined
): boolean {
  // Only full force probes an uncounted census: a failed probe must not mark a deferred host incompatible.
  return (
    censusNeedsHostDaemonProtocols(census) ||
    // A stopped incumbent leaves only daemons to rule out, and only the candidate can (#52171).
    census.incumbentStopped === true ||
    (force === true && census.liveSessions === null && isAnsweredCerudendTerminalCensus(census))
  )
}

/** Whether a deferral may still clear once the candidate names the live daemons. */
export function awaitsCandidateDaemonProbe(
  census: CerudendTerminalCensus,
  plan: CerudendUpdatePlan,
  asksCandidate: boolean
): boolean {
  return (
    asksCandidate &&
    plan.action === 'defer' &&
    (plan.code === 'cerudend_update_daemon_protocol_unverifiable' ||
      census.incumbentStopped === true)
  )
}

export function cerudendUpdatePlanner(
  record: CerudendActivationRecord,
  candidateVersion: string,
  force: CerudendUpdateForce | undefined
): (census: CerudendTerminalCensus, hostDaemonProtocols?: readonly number[]) => CerudendUpdatePlan {
  return (census, hostDaemonProtocols) =>
    planCerudendUpdate({
      record,
      candidateVersion,
      census,
      candidateDaemonProtocol: CURRENT_CERUDEND_DAEMON_PROTOCOL,
      ...(hostDaemonProtocols ? { hostDaemonProtocols } : {}),
      ...(force !== undefined ? { force } : {})
    })
}
