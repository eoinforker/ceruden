import type { CerudenRuntimeService } from '../../runtime/ceruden-runtime'
import type { CerudendFeatureReadiness } from '../../runtime/rpc/startup/cerudend-readiness'
import { placeUnshownLiveTerminalsBestEffort } from '../../runtime/terminal/adoption/unshown-live-terminal-placement'
import type { createCerudendStartupTiming } from '../diagnostics/cerudend-startup-timing'

/** Restored orchestration authority, the legacy terminal reconcile and unshown placement, in order. */
export async function restoreCerudendTerminalAuthority(
  runtime: CerudenRuntimeService,
  timed: ReturnType<typeof createCerudendStartupTiming>['time'],
  readiness: CerudendFeatureReadiness
): Promise<void> {
  await timed('orchestration', () => runtime.refreshRestoredOrchestrationAuthority())
  readiness.open('orchestration')
  // Terminal inventory stays on the critical path: no latch, every client needs it at connect.
  await timed('reconcile-terminals', () => runtime.reconcileLegacyWorkerTerminals())
  // Off the critical path: it waits for chat continuations and reports what they left.
  void runtime.reportWorkerStopsAcrossRestartOnce()

  await placeUnshownLiveTerminalsBestEffort(runtime)

  readiness.open('unshownPlacement')
}
