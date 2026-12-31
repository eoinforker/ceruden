// Rollback restores a pre-activation snapshot: older builds may not understand newer state.
// Stop, rescue, restore, then launch; the rescue and fenced journal allow recovery of interrupted steps.
import { logCerudendActivationOutcome } from '../activation/cerudend-activation-outcome-log'
import type { CerudendHostTransport } from './cerudend-host-transport'
import type { CerudendActivationRecord } from '../activation/cerudend-activation-record'
import type { CerudendTerminalCensus } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-terminal-census'
import type { CerudendActivationVerdict } from '../activation/cerudend-activation-gate'
import type { CerudendDaemonProtocolFacts } from '../activation/cerudend-daemon-protocol-crossing'
import { readCerudendActivationRecord } from '../activation/cerudend-activation-record-store'
import { sameCerudendActivationRecord } from '../activation/cerudend-activation-transaction'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'
import {
  resolveCerudendActivationReadinessTimeout,
  withCerudendActivationLock
} from '../activation/cerudend-activation-lock'
import { cerudendActivationFenceRefusal } from '../activation/cerudend-activation-fence-hold'
import { CERUDEND_STARTUP_READINESS_TIMEOUT_MS } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-profile-preflight'
import { rollbackCerudendLocked } from '../lifecycle/cerudend-rollback-transition'

export type CerudendRollbackOptions = {
  conn: CerudendHostTransport
  host: RemoteHostPlatform
  remoteHome: string
  record: CerudendActivationRecord
  nodePath: string
  userDataDir: string
  bindHost: string
  port: number
  census: CerudendTerminalCensus
  /** Close terminal admission, then recount under the host lock; any failure is unverifiable. */
  recountCensus: (admissionFenceId?: string) => Promise<CerudendTerminalCensus>
  /** Reopen admission if rollback leaves the incumbent serving. */
  releaseIncumbentAdmission: (admissionFenceId?: string) => Promise<void>
  /** Expected hash from the client's copy of the rollback target. */
  targetBuildHash: string
  /** Protocol facts from the same target bytes. */
  targetDaemonProtocol: CerudendDaemonProtocolFacts
  readinessTimeoutMs?: number
  now?: () => Date
  sleep?: (ms: number) => Promise<void>
  signal?: AbortSignal
}

export type CerudendRollbackResult =
  | {
      outcome: 'rolled-back'
      target: string
      discarded: string[]
      verdict: CerudendActivationVerdict
    }
  | { outcome: 'refused'; code: string; reason: string }
  | { outcome: 'failed'; code: string; reason: string }

export async function rollbackCerudend(
  input: CerudendRollbackOptions
): Promise<CerudendRollbackResult> {
  const options = {
    ...input,
    readinessTimeoutMs: resolveCerudendActivationReadinessTimeout(
      input.readinessTimeoutMs,
      CERUDEND_STARTUP_READINESS_TIMEOUT_MS
    )
  }
  return logCerudendActivationOutcome(
    `rollback to ${options.record.previous ?? 'none'}`,
    () =>
      withCerudendActivationLock(
        options,
        async (lock) => {
          if (
            !sameCerudendActivationRecord(
              await readCerudendActivationRecord(options),
              options.record
            )
          ) {
            return {
              outcome: 'refused',
              code: 'cerudend_rollback_record_changed',
              reason:
                'The host activation record changed while this rollback was waiting. Refresh the ' +
                'host state and review the new rollback target before trying again.'
            }
          }
          return rollbackCerudendLocked(options, lock)
        },
        async () => {
          const { code, reason } = await cerudendActivationFenceRefusal(options, 'rollback')
          return { outcome: 'refused', code, reason }
        }
      ),
    ['rolled-back']
  )
}
