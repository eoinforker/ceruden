import type { CerudendManagedStopRequest } from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stop-request'
import { persistCerudendDaemonRetirementRecord } from './cerudend-completed-stop-receipt'
import type { CerudendDaemonRetirement } from '../../daemon/cerudend-daemon-retirement'
import { stopCerudendAutomationScheduler } from '../../host-runtime/cerudend-automations'
import { holdCerudendTerminalAdmissionUntilExit } from './cerudend-stop-terminal-admission'
import { markHostShuttingDown } from '../../../startup/quit/host-shutdown-state'

// Keep daemon imports lazy so entry loading cannot initialize native code.
async function retireLazily(signal?: AbortSignal): Promise<CerudendDaemonRetirement> {
  const { retireCerudendDaemonIfIdle } = await import('../../daemon/cerudend-daemon-retirement')
  return retireCerudendDaemonIfIdle(signal ? { signal } : {})
}

/** Record managed-stop outcomes without vetoing the stop. */
export async function prepareCerudendManagedStop(
  request: CerudendManagedStopRequest,
  retire: (signal?: AbortSignal) => Promise<CerudendDaemonRetirement> = retireLazily,
  stopAutomations: () => void = stopCerudendAutomationScheduler,
  holdTerminalAdmission: () => void = holdCerudendTerminalAdmissionUntilExit,
  signal?: AbortSignal
): Promise<void> {
  // Shutting down from here, before the drain, so nothing gated on it starts during retirement.
  markHostShuttingDown()
  // Fence spawns before potentially slow daemon retirement.
  holdTerminalAdmission()
  // Stop dispatch before census so new runs cannot race shutdown.
  stopAutomations()
  if (!request.retireIdleDaemon || signal?.aborted) {
    return
  }
  const outcome = await retire(signal).catch((error: unknown): CerudendDaemonRetirement => ({
    retirement: 'unverifiable',
    liveSessions: null,
    reason: `Retirement failed: ${error instanceof Error ? error.message : String(error)}`
  }))
  // Late completion after the bounded prepare budget elapsed must not write stale receipts.
  if (signal?.aborted) {
    return
  }
  try {
    persistCerudendDaemonRetirementRecord(request, outcome)
  } catch (error) {
    // Missing retirement records remain unverifiable to the completion reader.
    console.error('[cerudend] could not record daemon retirement:', error)
  }
}
