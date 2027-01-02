import {
  buildPrWatchKey,
  type PrWatchEvent,
  type PrWatchStatus,
  type PrWatchTarget
} from '../../../shared/git/pr-watch-types'
import {
  buildPrWatchWakeSummary,
  diffPrWatchSnapshot,
  PR_WATCH_CONFLICT_SIGNATURE
} from './pr-watch-diff'
import { defaultRunGhPrView, type PrWatchGhRunner } from './pr-watch-gh-runner'

export type { PrWatchGhRunner }
export const DEFAULT_PR_WATCH_POLL_INTERVAL_MS = 90_000
export const DEFAULT_PR_WATCH_MAX_WAKES = 6

export type PrWatchAgentWaker = (target: PrWatchTarget, summary: string) => Promise<boolean>

export type PrWatchServiceOptions = {
  readonly pollIntervalMs?: number
  readonly maxWakes?: number
  readonly now?: () => number
  readonly runGhPrView?: PrWatchGhRunner
  readonly wakeWorkspaceAgent?: PrWatchAgentWaker
  readonly onEvent?: (event: PrWatchEvent) => void
}

type ActiveWatchRecord = {
  target: PrWatchTarget
  status: PrWatchStatus
  seenKeys: ReadonlySet<string>
  hasBaseline: boolean
  timer: ReturnType<typeof setTimeout> | null
  inFlight: boolean
  abortController: AbortController
}

/** Polls watched workspace PRs at a coarse interval and wakes the workspace agent on new issues. */
export class PrWatchService {
  private readonly watches = new Map<string, ActiveWatchRecord>()
  private readonly listeners = new Set<(event: PrWatchEvent) => void>()
  private readonly pollIntervalMs: number
  private readonly maxWakes: number
  private readonly now: () => number
  private readonly runGhPrView: PrWatchGhRunner
  private readonly wakeWorkspaceAgent: PrWatchAgentWaker
  private disposed = false

  constructor(options: PrWatchServiceOptions = {}) {
    this.pollIntervalMs = Math.max(
      1_000,
      options.pollIntervalMs ?? DEFAULT_PR_WATCH_POLL_INTERVAL_MS
    )
    this.maxWakes = Math.max(1, Math.floor(options.maxWakes ?? DEFAULT_PR_WATCH_MAX_WAKES))
    this.now = options.now ?? Date.now
    this.runGhPrView = options.runGhPrView ?? defaultRunGhPrView
    this.wakeWorkspaceAgent = options.wakeWorkspaceAgent ?? (async () => false)
    if (options.onEvent) {
      this.listeners.add(options.onEvent)
    }
  }

  onEvent(listener: (event: PrWatchEvent) => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getStatus(worktreeId: string, prNumber: number): PrWatchStatus | null {
    return this.watches.get(buildPrWatchKey(worktreeId, prNumber))?.status ?? null
  }

  listStatuses(): PrWatchStatus[] {
    return Array.from(this.watches.values(), (entry) => entry.status)
  }

  startWatch(target: PrWatchTarget): PrWatchStatus {
    if (this.disposed) {
      throw new Error('PrWatchService is disposed')
    }
    const watchKey = buildPrWatchKey(target.worktreeId, target.prNumber)
    const existing = this.watches.get(watchKey)
    if (existing?.status.active) {
      return existing.status
    }
    if (existing) {
      this.cleanupRecord(existing)
    }

    const status: PrWatchStatus = {
      watchKey,
      worktreeId: target.worktreeId,
      repoPath: target.repoPath,
      prNumber: target.prNumber,
      repoSlug: target.repoSlug ?? null,
      prUrl: target.prUrl ?? null,
      active: true,
      startedAt: this.now(),
      lastCheckedAt: null,
      lastWokeAt: null,
      wakeCount: 0,
      maxWakes: this.maxWakes,
      lastError: null,
      stopReason: null,
      prState: null,
      failingCheckCount: 0,
      reviewCommentCount: 0,
      hasMergeConflict: false
    }

    const record: ActiveWatchRecord = {
      target,
      status,
      seenKeys: new Set<string>(),
      hasBaseline: false,
      timer: null,
      inFlight: false,
      abortController: new AbortController()
    }
    this.watches.set(watchKey, record)
    this.emit({ watchKey, status })
    void this.pollWatch(watchKey, record)
    return status
  }

  stopWatch(
    worktreeId: string,
    prNumber: number,
    reason = 'Stopped by user'
  ): PrWatchStatus | null {
    const watchKey = buildPrWatchKey(worktreeId, prNumber)
    const record = this.watches.get(watchKey)
    if (!record) {
      return null
    }
    return this.finishWatch(watchKey, record, { stopReason: reason })
  }

  async pollNow(worktreeId: string, prNumber: number): Promise<PrWatchStatus | null> {
    const watchKey = buildPrWatchKey(worktreeId, prNumber)
    const record = this.watches.get(watchKey)
    if (!record || !record.status.active) {
      return record?.status ?? null
    }
    await this.pollWatch(watchKey, record)
    return record.status
  }

  dispose(): void {
    if (this.disposed) {
      return
    }
    this.disposed = true
    for (const record of this.watches.values()) {
      this.cleanupRecord(record)
    }
    this.watches.clear()
    this.listeners.clear()
  }

  private isLive(watchKey: string, record: ActiveWatchRecord): boolean {
    return !this.disposed && this.watches.get(watchKey) === record && record.status.active
  }

  private scheduleNextPoll(watchKey: string, record: ActiveWatchRecord): void {
    this.clearRecordTimer(record)
    if (!this.isLive(watchKey, record)) {
      return
    }
    const timer = setTimeout(() => {
      record.timer = null
      void this.pollWatch(watchKey, record)
    }, this.pollIntervalMs)
    timer.unref?.()
    record.timer = timer
  }

  private finishWatch(
    watchKey: string,
    record: ActiveWatchRecord,
    patch: Partial<PrWatchStatus>,
    wakeSummary?: string
  ): PrWatchStatus {
    this.cleanupRecord(record)
    record.status = { ...record.status, ...patch, active: false }
    this.watches.delete(watchKey)
    this.emit({ watchKey, status: record.status, ...(wakeSummary ? { wakeSummary } : {}) })
    return record.status
  }

  private async pollWatch(watchKey: string, record: ActiveWatchRecord): Promise<void> {
    if (!this.isLive(watchKey, record) || record.inFlight) {
      return
    }
    record.inFlight = true
    try {
      const snapshot = await this.runGhPrView(record.target, record.abortController.signal)
      if (!this.isLive(watchKey, record)) {
        return
      }
      const checkedAt = this.now()
      const diff = diffPrWatchSnapshot(record.seenKeys, snapshot, !record.hasBaseline)
      record.hasBaseline = true

      const snapshotFields: Partial<PrWatchStatus> = {
        lastCheckedAt: checkedAt,
        lastError: null,
        prState: snapshot.state,
        prUrl: snapshot.url ?? record.status.prUrl,
        failingCheckCount: snapshot.failingChecks.length,
        reviewCommentCount: snapshot.reviewItems.length,
        hasMergeConflict: snapshot.mergeable === 'CONFLICTING'
      }

      if (diff.shouldStop) {
        record.seenKeys = diff.nextSeenKeys
        this.finishWatch(watchKey, record, { ...snapshotFields, stopReason: diff.stopReason })
        return
      }

      const hasNewIssues =
        diff.newFailingChecks.length > 0 || diff.newReviewItems.length > 0 || diff.newConflict
      let wakeCount = record.status.wakeCount
      let lastWokeAt = record.status.lastWokeAt
      let wakeSummary: string | undefined
      let hitWakeCap = false
      let woke = false

      if (hasNewIssues) {
        if (wakeCount >= record.status.maxWakes) {
          hitWakeCap = true
        } else {
          const candidateSummary = buildPrWatchWakeSummary(record.target.prNumber, diff)
          try {
            woke = (await this.wakeWorkspaceAgent(record.target, candidateSummary)) === true
          } catch {
            woke = false
          }
          if (woke) {
            wakeSummary = candidateSummary
            wakeCount += 1
            lastWokeAt = checkedAt
            hitWakeCap = wakeCount >= record.status.maxWakes
          }
        }
      }

      if (!this.isLive(watchKey, record)) {
        return
      }

      // Only mark alerted issues as seen once an agent actually received the wake.
      if (hasNewIssues && !woke) {
        const retainedSeenKeys = new Set<string>(diff.nextSeenKeys)
        for (const check of diff.newFailingChecks) {
          retainedSeenKeys.delete(check.key)
        }
        for (const item of diff.newReviewItems) {
          retainedSeenKeys.delete(item.key)
        }
        if (diff.newConflict) {
          retainedSeenKeys.delete(PR_WATCH_CONFLICT_SIGNATURE)
        }
        record.seenKeys = retainedSeenKeys
      } else {
        record.seenKeys = diff.nextSeenKeys
      }
      if (hitWakeCap) {
        this.finishWatch(
          watchKey,
          record,
          {
            ...snapshotFields,
            lastWokeAt,
            wakeCount,
            stopReason: `Reached wake limit (${record.status.maxWakes})`
          },
          wakeSummary
        )
        return
      }

      record.status = { ...record.status, ...snapshotFields, lastWokeAt, wakeCount }
      this.emit({ watchKey, status: record.status, ...(wakeSummary ? { wakeSummary } : {}) })
      this.scheduleNextPoll(watchKey, record)
    } catch (error) {
      if (!this.isLive(watchKey, record)) {
        return
      }
      const message = error instanceof Error ? error.message : 'Failed to poll pull request status'
      record.status = { ...record.status, lastCheckedAt: this.now(), lastError: message }
      this.emit({ watchKey, status: record.status })
      this.scheduleNextPoll(watchKey, record)
    } finally {
      record.inFlight = false
    }
  }

  private cleanupRecord(record: ActiveWatchRecord): void {
    this.clearRecordTimer(record)
    record.abortController.abort()
  }

  private clearRecordTimer(record: ActiveWatchRecord): void {
    if (record.timer !== null) {
      clearTimeout(record.timer)
      record.timer = null
    }
  }

  private emit(event: PrWatchEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event)
      } catch {
        // Isolate listener failures from PR watch polling.
      }
    }
  }
}
