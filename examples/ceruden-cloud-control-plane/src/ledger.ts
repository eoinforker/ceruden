import { toComputer, type Computer } from './ledger-rows'
import {
  allowedOnSeconds,
  EXTRA_START_SECONDS,
  FREE_STARTS_PER_DAY,
  MAX_STARTS_PER_DAY,
  PLANS,
  secondsUsed,
  type Size
} from './plans'
import { TeamStore } from './team-store'

const DAY_MS = 24 * 3600_000
const SETTLING_MS = 2 * 60_000
const IDLE_MS = 30 * 60_000
const LOW_TIME_MS = 60 * 60_000
const REFRESH_AFTER_MS = 11 * DAY_MS
const KEPT_AFTER_PLAN_MS = 30 * DAY_MS
const MAX_CHECK_BATCH = 80
const MAX_REFRESH_BATCH = 50

export type StartRefusal =
  | 'no_plan'
  | 'out_of_hours'
  | 'limit_reached'
  | 'too_many_kept'
  | 'rate_limited'
  | 'gone'
export type StartResult = { ok: true; ttlSeconds: number } | { ok: false; reason: StartRefusal }

/** Accounts, sessions and hours. One Durable Object, so every check and write happens in order. */
export class CloudLedger extends TeamStore {
  usage(userId: string): { usedSeconds: number; on: number } {
    this.settleAll(this.account(userId)?.payerId ?? userId, Date.now())
    const on = this.computers(userId).filter(({ isOn }) => isOn).length
    return { usedSeconds: this.account(userId)?.usedSeconds ?? 0, on }
  }

  owned(userId: string, boatId: string): Computer | null {
    const [row] = this.sql(
      'SELECT * FROM computers WHERE user_id = ? AND boat_id = ?',
      userId,
      boatId
    )
    return row ? toComputer(row) : null
  }

  /** Sets the hours aside before Boat is asked, so two starts at once can't spend the same ones. */
  reserveCreate(
    userId: string,
    requestKey: string,
    size: Size,
    requestedSeconds: number | null
  ): StartResult & { boatId?: string | null } {
    const now = Date.now()
    const [row] = this.sql(
      'SELECT * FROM computers WHERE user_id = ? AND request_key = ?',
      userId,
      requestKey
    )
    if (row) {
      const { boatId, meteredAt, stopsAt } = toComputer(row)
      return { ok: true, ttlSeconds: (stopsAt - meteredAt) / 1000, boatId }
    }
    const plan = this.account(userId)?.plan
    if (plan && this.computers(userId).length >= PLANS[plan].maxKept) {
      return { ok: false, reason: 'too_many_kept' }
    }
    const allowed = this.allow(userId, size, requestedSeconds, now)
    if (allowed.ok) {
      this.sql(
        'INSERT INTO computers VALUES (?, ?, NULL, ?, 1, ?, ?, ?)',
        userId,
        requestKey,
        size,
        now,
        now + allowed.ttlSeconds * 1000,
        now
      )
    }
    return allowed
  }

  attach(userId: string, requestKey: string, boatId: string): void {
    this.sql(
      'UPDATE computers SET boat_id = ? WHERE user_id = ? AND request_key = ?',
      boatId,
      userId,
      requestKey
    )
  }

  release(userId: string, requestKey: string): void {
    this.sql(
      'DELETE FROM computers WHERE user_id = ? AND request_key = ? AND boat_id IS NULL',
      userId,
      requestKey
    )
  }

  /** For waking a computer, or changing how long one that is on may stay on. */
  reserveOn(userId: string, boatId: string, requestedSeconds: number | null): StartResult {
    const now = Date.now()
    this.settleAll(this.account(userId)?.payerId ?? userId, now)
    const computer = this.owned(userId, boatId)
    if (!computer) {
      return { ok: false, reason: 'gone' }
    }
    this.sql('UPDATE computers SET is_on = 0 WHERE boat_id = ?', boatId)
    const allowed = this.allow(userId, computer.size, requestedSeconds, now, !computer.isOn)
    if (allowed.ok) {
      this.setOn(boatId, now, now + allowed.ttlSeconds * 1000, now)
    } else if (computer.isOn) {
      this.setOn(boatId, computer.meteredAt, computer.stopsAt, computer.changedAt)
    }
    return allowed
  }

  markOff(boatId: string): void {
    const [row] = this.sql('SELECT * FROM computers WHERE boat_id = ?', boatId)
    if (row && toComputer(row).isOn) {
      const now = Date.now()
      this.settle(toComputer(row), now)
      this.sql('UPDATE computers SET is_on = 0, changed_at = ? WHERE boat_id = ?', now, boatId)
    }
  }

  markRefreshed(boatId: string): void {
    this.sql(
      'UPDATE computers SET changed_at = ? WHERE boat_id = ? AND is_on = 0',
      Date.now(),
      boatId
    )
  }

  remove(boatId: string): void {
    this.markOff(boatId)
    this.sql('DELETE FROM computers WHERE boat_id = ?', boatId)
  }

  /** Brings the books in line with Boat, and returns the computers that must be stopped. */
  reconcile(
    seen: { id: string; userId: string; requestKey: string; isOn: boolean }[],
    seenAt: number
  ): string[] {
    const now = Date.now()
    const toStop: string[] = []
    const seenIds = new Set<string>()
    for (const box of seen) {
      seenIds.add(box.id)
      const [row] = this.sql(
        'SELECT * FROM computers WHERE boat_id = ? OR (user_id = ? AND request_key = ?) LIMIT 1',
        box.id,
        box.userId,
        box.requestKey
      )
      const computer = row ? toComputer(row) : null
      if (computer && !computer.boatId) {
        this.attach(box.userId, box.requestKey, box.id)
      }
      if (computer && computer.changedAt > seenAt - SETTLING_MS) {
        continue
      }
      const mayRun =
        computer?.isOn && computer.stopsAt > now && this.account(box.userId)?.plan !== null
      if (!mayRun || !box.isOn) {
        this.markOff(box.id)
      }
      if (!mayRun && box.isOn) {
        toStop.push(box.id)
      }
    }
    for (const row of this.sql(
      'SELECT boat_id FROM computers WHERE boat_id IS NOT NULL AND changed_at <= ?',
      seenAt - SETTLING_MS
    )) {
      const boatId = String(row.boat_id)
      if (!seenIds.has(boatId)) {
        this.remove(boatId)
      }
    }
    this.sql('DELETE FROM computers WHERE boat_id IS NULL AND metered_at < ?', seenAt - 30 * 60_000)
    this.pruneExpired(now)
    return toStop
  }

  /** Which computers to check for activity, and which sleeping disks need their 14-day clock renewed. */
  upkeep(): {
    toCheck: { id: string; userId: string; changedAt: number; needsTime: boolean }[]
    toRefresh: string[]
  } {
    const now = Date.now()
    this.noteMembers(now)
    const toCheck = this.sql(
      `SELECT * FROM computers WHERE is_on = 1 AND boat_id IS NOT NULL AND stops_at > ? AND changed_at < ?
       ORDER BY changed_at ASC LIMIT ?`,
      now,
      now - IDLE_MS,
      MAX_CHECK_BATCH
    )
      .map(toComputer)
      .map(({ boatId, userId, changedAt, stopsAt }) => ({
        id: String(boatId),
        userId,
        changedAt,
        needsTime: stopsAt - now < LOW_TIME_MS
      }))
    const toRefresh = this.sql(
      `SELECT boat_id FROM computers WHERE is_on = 0 AND boat_id IS NOT NULL AND changed_at < ?
       AND user_id IN (SELECT id FROM users WHERE MAX(period_end, member_until) > ?)
       ORDER BY changed_at ASC LIMIT ?`,
      now - REFRESH_AFTER_MS,
      now - KEPT_AFTER_PLAN_MS,
      MAX_REFRESH_BATCH
    ).map((row) => String(row.boat_id))
    return { toCheck, toRefresh }
  }

  sleepUnlessChanged(boatId: string, changedAt: number): boolean {
    const [row] = this.sql('SELECT * FROM computers WHERE boat_id = ?', boatId)
    if (!row || toComputer(row).changedAt !== changedAt) {
      return false
    }
    this.markOff(boatId)
    return true
  }

  private allow(
    userId: string,
    size: Size,
    requestedSeconds: number | null,
    now: number,
    countsAsStart = true
  ): StartResult {
    this.settleAll(this.account(userId)?.payerId ?? userId, now)
    const account = this.account(userId)
    if (!account?.plan) {
      return { ok: false, reason: 'no_plan' }
    }
    const plan = PLANS[account.plan]
    const on = this.pooledComputers(account.payerId).filter(
      ({ isOn, stopsAt }) => isOn && stopsAt > now
    )
    if (on.filter((computer) => computer.userId === userId).length >= plan.maxOn) {
      return { ok: false, reason: 'limit_reached' }
    }
    const day = Math.floor(now / DAY_MS)
    const nextStarts = countsAsStart ? this.startsToday(userId, day) + 1 : 0
    if (nextStarts > MAX_STARTS_PER_DAY) {
      return { ok: false, reason: 'rate_limited' }
    }
    const startPenalty = nextStarts > FREE_STARTS_PER_DAY ? EXTRA_START_SECONDS : 0
    const reservedSeconds = on.reduce(
      (sum, box) => sum + secondsUsed({ ...box, meteredAt: now, now: box.stopsAt }),
      0
    )
    const ttlSeconds = allowedOnSeconds({
      size,
      requestedSeconds,
      includedSeconds: account.includedSeconds + account.extraSeconds,
      usedSeconds: account.usedSeconds + startPenalty,
      reservedSeconds
    })
    if (ttlSeconds === null) {
      return { ok: false, reason: 'out_of_hours' }
    }
    if (countsAsStart) {
      this.sql('UPDATE users SET starts = ?, starts_day = ? WHERE id = ?', nextStarts, day, userId)
      if (startPenalty > 0) {
        this.chargeSeconds(userId, startPenalty)
      }
    }
    return { ok: true, ttlSeconds }
  }

  protected settleAll(payerId: string, now: number): void {
    for (const computer of this.pooledComputers(payerId)) {
      this.settle(computer, now)
    }
  }

  private settle(computer: Computer, now: number): void {
    if (!computer.isOn || !computer.boatId) {
      return
    }
    this.chargeSeconds(computer.userId, secondsUsed({ ...computer, now }))
    this.sql(
      'UPDATE computers SET metered_at = MAX(metered_at, ?) WHERE boat_id = ?',
      Math.min(now, computer.stopsAt),
      computer.boatId
    )
  }

  private setOn(boatId: string, meteredAt: number, stopsAt: number, changedAt: number): void {
    this.sql(
      'UPDATE computers SET is_on = 1, metered_at = ?, stops_at = ?, changed_at = ? WHERE boat_id = ?',
      meteredAt,
      stopsAt,
      changedAt,
      boatId
    )
  }
}
