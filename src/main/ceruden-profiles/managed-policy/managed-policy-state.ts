import type {
  CerudenManagedPolicy,
  CerudenManagedPolicyLoadState
} from '../../../shared/ceruden-profiles/ceruden-managed-policy'
import { loadManagedPolicy } from './managed-policy-reader'

let currentState: CerudenManagedPolicyLoadState = { status: 'none' }

export async function initializeManagedPolicy(
  options?: Parameters<typeof loadManagedPolicy>[0]
): Promise<CerudenManagedPolicyLoadState> {
  currentState = await loadManagedPolicy(options)
  if (currentState.status === 'invalid') {
    console.warn(
      `[ceruden-managed-policy] Managed policy from ${currentState.source} is invalid; failing closed: ${currentState.error}`
    )
  }
  return currentState
}

export function getManagedPolicyState(): CerudenManagedPolicyLoadState {
  return currentState
}

export function getActiveManagedPolicy(): CerudenManagedPolicy | undefined {
  return currentState.status === 'active' ? currentState.policy : undefined
}

/** True whenever an OS managed policy is present (active OR malformed/fail-closed). */
export function isDeviceManaged(): boolean {
  return currentState.status !== 'none'
}

/**
 * True only when the policy forces sign-in: an active requireSignIn policy, or any
 * malformed policy (fail closed). A telemetry-only policy keeps local profiles usable.
 */
export function isSignInRequiredByManagedPolicy(): boolean {
  return (
    currentState.status === 'invalid' ||
    (currentState.status === 'active' && currentState.policy.requireSignIn)
  )
}

export function setManagedPolicyStateForTests(state: CerudenManagedPolicyLoadState): void {
  currentState = state
}

export function resetManagedPolicyStateForTests(): void {
  currentState = { status: 'none' }
}
