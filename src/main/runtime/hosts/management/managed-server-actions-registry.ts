/** Desktop main publishes managed-server actions for runtime RPC; headless hosts without a registry advertise none. */
import type {
  CerudendManagedPastLiveTerminals,
  CerudendManagedCancelStopResult,
  CerudendManagedDeployResult,
  CerudendManagedForgetResult,
  CerudendManagedRecoveryResult,
  CerudendManagedRollbackResult,
  CerudendManagedRuntimeStatus,
  CerudendManagedStopResult
} from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'

export type ManagedServerActions = {
  /** `terminalCensus: false` reports terminals as uncounted instead of asking the server. */
  status: (
    selector: string,
    options?: { terminalCensus?: boolean }
  ) => Promise<CerudendManagedRuntimeStatus>
  update: (
    selector: string,
    force: boolean,
    pastLiveTerminals?: CerudendManagedPastLiveTerminals,
    /** With force, accepts that terminals cerudend runs itself end when the census cannot count them. */
    endInProcessTerminals?: boolean
  ) => Promise<CerudendManagedDeployResult>
  rollback: (selector: string) => Promise<CerudendManagedRollbackResult>
  /** `acceptChangedState` restores the snapshot over state a rejected build changed. */
  recover: (
    selector: string,
    acceptChangedState?: boolean
  ) => Promise<CerudendManagedRecoveryResult>
  stop: (selector: string) => Promise<CerudendManagedStopResult>
  cancelStop: (selector: string) => Promise<CerudendManagedCancelStopResult>
  forget: (selector: string) => Promise<CerudendManagedForgetResult>
  /** Forget only while another saved entry still manages the same server. */
  forgetRedundant: (selector: string) => Promise<CerudendManagedForgetResult>
}

let registered: ManagedServerActions | null = null

export function registerManagedServerActions(actions: ManagedServerActions | null): void {
  registered = actions
}

export function getManagedServerActions(): ManagedServerActions | null {
  return registered
}
