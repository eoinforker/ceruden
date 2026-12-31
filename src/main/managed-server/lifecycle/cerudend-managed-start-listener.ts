import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import type { CerudendManagedServing } from './cerudend-managed-serving'

// Kept apart from cerudend-managed-serving so boot can install it without loading the managed stack.
export type ManagedCerudendStartListener = {
  starting: (target: SshTarget) => void
  /** Unverifiable results include the reason and log tail. */
  settled: (target: SshTarget, environmentId: string, serving: CerudendManagedServing) => void
}

let startListener: ManagedCerudendStartListener | null = null

export function setManagedCerudendStartListener(
  listener: ManagedCerudendStartListener | null
): void {
  startListener = listener
}

export function getManagedCerudendStartListener(): ManagedCerudendStartListener | null {
  return startListener
}
