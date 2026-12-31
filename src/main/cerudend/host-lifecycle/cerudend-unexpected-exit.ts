import { uptime } from 'node:os'
import type { CerudendUnexpectedExit } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-unexpected-exit'
import type { CerudendLockRecord } from '../instance-lock/cerudend-instance-lock-record'

/** A reclaimed cerudend lock from this boot means that run died; without boot evidence a reboot cannot be ruled out. */
export function reclaimedUnexpectedExit(
  holder: CerudendLockRecord,
  self: Pick<CerudendLockRecord, 'bootId'>,
  // Linux reads the kernel boot time; elsewhere the OS uptime gives it.
  bootStartedAtMs: number = Date.now() - uptime() * 1000
): CerudendUnexpectedExit | null {
  const sameBoot =
    holder.bootId && self.bootId
      ? holder.bootId === self.bootId
      : Date.parse(holder.acquiredAt) >= bootStartedAtMs
  return holder.role !== 'desktop' && sameBoot
    ? { pid: holder.pid, version: holder.version, acquiredAt: holder.acquiredAt }
    : null
}

let previousUnexpectedExit: CerudendUnexpectedExit | null = null
let runFailed = false

/** A fatal stop keeps the instance lock, so the next start reports this run as unexpected. */
export function markCerudendRunFailed(): void {
  runFailed = true
}

export function cerudendRunFailed(): boolean {
  return runFailed
}

/** Set once from the startup lock acquisition, before readiness publishes health. */
export function recordCerudendPreviousUnexpectedExit(exit: CerudendUnexpectedExit | null): void {
  previousUnexpectedExit = exit
}

export function cerudendPreviousUnexpectedExit(): CerudendUnexpectedExit | null {
  return previousUnexpectedExit
}
