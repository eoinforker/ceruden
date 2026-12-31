import { waitForPromiseWithSignal } from '../../../shared/concurrency/abort-signal-reason'

/** Tracks per-session background baseline captures so rewind reads, restores, and prunes drain them first. */
export class PendingRewindCaptures {
  private readonly bySession = new Map<string, Set<Promise<void>>>()

  track(sessionId: string, capture: Promise<void>): void {
    let active = this.bySession.get(sessionId)
    if (!active) {
      active = new Set()
      this.bySession.set(sessionId, active)
    }
    const tracked = capture
      .catch(() => {})
      .finally(() => {
        active?.delete(tracked)
        if (active?.size === 0 && this.bySession.get(sessionId) === active) {
          this.bySession.delete(sessionId)
        }
      })
    active.add(tracked)
  }

  async wait(sessionId: string, signal?: AbortSignal): Promise<void> {
    for (;;) {
      const active = this.bySession.get(sessionId)
      if (!active || active.size === 0) {
        return
      }
      const batch = Promise.all(active).then(() => {})
      await (signal ? waitForPromiseWithSignal(batch, signal) : batch)
    }
  }
}
