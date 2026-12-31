// Turn concurrency slot pool with soft daily USD budget gating and blocking-child deadlock bypass.
// Daily ledger and budget math live in `./daily-spend-ledger` and are re-exported here.
import {
  DailySpendLedger,
  evaluateBudgetGate,
  utcDayKey,
  type BudgetLimits,
  type BudgetScope
} from './daily-spend-ledger'

export {
  DailySpendLedger,
  DEFAULT_BYTES_PER_TOKEN,
  estimateAbortedUsageUsd,
  evaluateBudgetGate,
  MAX_SPREAD_DAYS,
  resolveBotDailyCapUsd,
  spreadOverDays,
  UTC_DAY_MS,
  utcDayKey,
  type AbortedUsageInput,
  type BudgetGateDecision,
  type BudgetLimits,
  type BudgetScope,
  type DaySpendSlice
} from './daily-spend-ledger'

export type TurnWaitReason = 'budget' | 'slot'

export type TurnSlotRequest = {
  turnId: string
  botId: string
  parentTurnId?: string | null
  parentBlockedOnChild?: boolean
}

export type TurnSlotLease = { turnId: string; bypassed: boolean; release: () => void }
export type TryAcquireResult =
  | ({ status: 'admitted' } & TurnSlotLease)
  | { status: 'waiting'; reason: TurnWaitReason; budgetScope?: BudgetScope }

export type TurnPoolSnapshot = {
  /** Total active leases, including parents blocked waiting on an active bypassed child. */
  activeCount: number
  maxConcurrent: number
  queued: { turnId: string; botId: string; reason: TurnWaitReason }[]
}

type QueuedTurn = {
  request: TurnSlotRequest
  waitReason: TurnWaitReason
  resolve: (lease: TurnSlotLease) => void
  reject: (error: Error) => void
  cleanup?: () => void
}

export type TurnSlotPoolOptions = {
  maxConcurrent: number
  limits?: BudgetLimits
  ledger?: DailySpendLedger
  now?: () => number
}

/** Coordinates turn concurrency and soft daily spend caps without deadlocking blocking children. */
export class TurnSlotPool {
  private readonly maxConcurrent: number
  private readonly ledger: DailySpendLedger
  private readonly now: () => number
  private limits: BudgetLimits
  // Maps active turnId -> parentTurnId currently blocked on it (for bypassed children), or null.
  private readonly active = new Map<string, string | null>()
  private readonly queue: QueuedTurn[] = []

  constructor(options: TurnSlotPoolOptions) {
    if (!Number.isSafeInteger(options.maxConcurrent) || options.maxConcurrent < 1) {
      throw new Error('maxConcurrent must be an integer >= 1')
    }
    this.maxConcurrent = options.maxConcurrent
    this.limits = options.limits ?? {}
    this.ledger = options.ledger ?? new DailySpendLedger()
    this.now = options.now ?? (() => Date.now())
  }

  updateLimits(limits: BudgetLimits): void {
    this.limits = limits
    this.drain()
  }

  tryAcquire(request: TurnSlotRequest): TryAcquireResult {
    if (this.hasTurn(request.turnId)) {
      throw new Error(`Turn "${request.turnId}" is already active or queued`)
    }
    const check = this.checkAdmission(request)
    if (!check.admitted) {
      return {
        status: 'waiting',
        reason: check.reason,
        ...(check.scope ? { budgetScope: check.scope } : {})
      }
    }
    return { status: 'admitted', ...this.admit(request, check.bypassed) }
  }

  acquire(request: TurnSlotRequest, signal?: AbortSignal): Promise<TurnSlotLease> {
    if (signal?.aborted) {
      return Promise.reject(new Error(`Turn "${request.turnId}" aborted while waiting`))
    }
    if (this.hasTurn(request.turnId)) {
      return Promise.reject(new Error(`Turn "${request.turnId}" is already active or queued`))
    }
    const check = this.checkAdmission(request)
    if (check.admitted) {
      return Promise.resolve(this.admit(request, check.bypassed))
    }
    return new Promise<TurnSlotLease>((resolve, reject) => {
      const entry: QueuedTurn = { request, waitReason: check.reason, resolve, reject }
      if (signal) {
        const onAbort = (): void => {
          this.cancel(request.turnId, 'Turn aborted while waiting')
        }
        signal.addEventListener('abort', onAbort, { once: true })
        entry.cleanup = () => signal.removeEventListener('abort', onAbort)
      }
      this.queue.push(entry)
    })
  }

  /** Re-evaluates queued turns after slot release, limit raise, or UTC day rollover. */
  drain(): void {
    for (let i = 0; i < this.queue.length;) {
      const entry = this.queue[i]!
      const check = this.checkAdmission(entry.request)
      if (check.admitted) {
        this.queue.splice(i, 1)
        entry.cleanup?.()
        entry.resolve(this.admit(entry.request, check.bypassed))
        continue
      }
      entry.waitReason = check.reason
      i += 1
    }
  }

  cancel(turnId: string, reason = 'Turn cancelled while waiting'): boolean {
    const i = this.queue.findIndex((entry) => entry.request.turnId === turnId)
    if (i === -1) {
      return false
    }
    const [removed] = this.queue.splice(i, 1)
    removed!.cleanup?.()
    removed!.reject(new Error(reason))
    return true
  }

  status(): TurnPoolSnapshot {
    return {
      activeCount: this.active.size,
      maxConcurrent: this.maxConcurrent,
      queued: this.queue.map((e) => ({
        turnId: e.request.turnId,
        botId: e.request.botId,
        reason: e.waitReason
      }))
    }
  }

  private hasTurn(turnId: string): boolean {
    return this.active.has(turnId) || this.queue.some((e) => e.request.turnId === turnId)
  }

  /** Active turns excluding parents currently idle-blocked on an active bypassed child. */
  private occupiedSlots(): number {
    const blockedParents = new Set<string>()
    for (const parentId of this.active.values()) {
      if (parentId && this.active.has(parentId)) {
        blockedParents.add(parentId)
      }
    }
    return this.active.size - blockedParents.size
  }

  private checkAdmission(
    req: TurnSlotRequest
  ):
    | { admitted: true; bypassed: boolean }
    | { admitted: false; reason: TurnWaitReason; scope?: BudgetScope } {
    // A child whose parent holds a slot and blocks on it bypasses both gates to prevent deadlock.
    if (
      req.parentBlockedOnChild === true &&
      req.parentTurnId &&
      this.active.has(req.parentTurnId)
    ) {
      return { admitted: true, bypassed: true }
    }
    const day = utcDayKey(this.now())
    const spent = {
      globalUsd: this.ledger.spentGlobal(day),
      botUsd: this.ledger.spentForBot(req.botId, day)
    }
    const budget = evaluateBudgetGate(this.limits, spent, req.botId, day)
    if (!budget.allowed) {
      return { admitted: false, reason: 'budget', scope: budget.scope }
    }
    return this.occupiedSlots() >= this.maxConcurrent
      ? { admitted: false, reason: 'slot' }
      : { admitted: true, bypassed: false }
  }

  private admit(request: TurnSlotRequest, bypassed: boolean): TurnSlotLease {
    const blockedParent = bypassed && request.parentTurnId ? request.parentTurnId : null
    this.active.set(request.turnId, blockedParent)
    let released = false
    return {
      turnId: request.turnId,
      bypassed,
      release: () => {
        if (!released) {
          released = true
          this.active.delete(request.turnId)
          // Promote still-running bypassed children if their parent releases first.
          for (const [id, parentId] of this.active) {
            if (parentId === request.turnId) {
              this.active.set(id, null)
            }
          }
          this.drain()
        }
      }
    }
  }
}
