import { registerAgentCliConsent } from '../../runtime/host-runtime-capabilities'
import { disposeAgentCliAutoUpdate } from '../../runtime/construction/runtime-agent-cli-auto-update'
import type { AutomationService } from '../../automations/automation-service'
import type { Store } from '../../persistence/loading-store/store'
import type { CerudenRuntimeService } from '../../runtime/ceruden-runtime'
import { startWorkspaceCleanupRunner } from '../../workspaces/cleanup/workspace-cleanup-runner-startup'
import { getWorkspaceCleanupRunner } from '../../workspaces/cleanup/workspace-cleanup-runner-registry'
import { cerudendAutomationsKeepHostBusy, startCerudendAutomations } from './cerudend-automations'
import type { CerudendUsageClients } from './cerudend-usage-service'

/** The host's own background jobs: automation schedules and workspace cleanup rules. */
export function startCerudendSchedulers(
  runtime: CerudenRuntimeService,
  store: Store,
  usage: CerudendUsageClients,
  registerCleanup: (cleanup: () => void) => void,
  behindFastWindow = false
): { automations: AutomationService } {
  const automations = startCerudendAutomations(runtime, store, usage, registerCleanup)
  const cleanupRunner = startWorkspaceCleanupRunner(runtime, store)
  registerCleanup(() => cleanupRunner?.stop())
  registerAgentCliConsent(runtime, store)
  void store.gcStaleWorktreeMeta().catch((error) => {
    console.warn('[worktrees] Failed to collect stale worktree metadata:', error)
  })
  if (!behindFastWindow) {
    runtime.agentCliAutoUpdate().activate()
    registerCleanup(() => disposeAgentCliAutoUpdate(runtime))
  }
  return { automations }
}

/** A cleanup run mid-removal must finish before idle exit, like a pending automation run. */
export function cerudendSchedulersKeepHostBusy(
  runtime: CerudenRuntimeService,
  store: Store
): boolean {
  return (
    runtime.agentCliAutoUpdate().loaded?.installing() === true ||
    cerudendAutomationsKeepHostBusy(store) ||
    getWorkspaceCleanupRunner(runtime)?.isRunning() === true
  )
}
