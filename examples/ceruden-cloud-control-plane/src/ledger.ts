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
/** How long Boat may take to show a change we just asked for. */
const SETTLING_MS = 2 * 60_000
const IDLE_MS = 30 * 60_000
/** Ask for more time when less than this is left. */
const LOW_TIME_MS = 60 * 60_000
/** Boat may delete a disk 14 days after it last slept. */
const REFRESH_AFTER_MS = 11 * DAY_MS
/** How long files are kept once a plan ends. */
const KEPT_AFTER_PLAN_MS = 30 * DAY_MS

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
      // A retry must ask Boat for exactly the same thing, or it counts as a different request.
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

  /** Boat never made the computer, so its hours come back. */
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
    // Lets go of its own reservation first; it is about to be replaced.
    this.sql('UPDATE computers SET is_on = 0 WHERE boat_id = ?', boatId)
    const allowed = this.allow(userId, computer.size, requestedSeconds, now, !computer.isOn)
    if (allowed.ok) {
      this.setOn(boatId, now, now + allowed.ttlSeconds * 1000)
    } else if (computer.isOn) {
      this.setOn(boatId, computer.meteredAt, computer.stopsAt)
    }
    return allowed
  }

  markOff(boatId: string): void {
    const [row] = this.sql('SELECT * FROM computers WHERE boat_id = ?', boatId)
    // Marking it off again would keep pushing back the date its disk needs renewing.
    if (row && toComputer(row).isOn) {
      this.settle(toComputer(row), Date.now())
      this.sql(
        'UPDATE computers SET is_on = 0, changed_at = ? WHERE boat_id = ?',
        Date.now(),
        boatId
      )
    }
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
    for (const box of seen) {
      const [row] = this.sql(
        'SELECT * FROM computers WHERE user_id = ? AND request_key = ?',
        box.userId,
        box.requestKey
      )
      const computer = row ? toComputer(row) : null
      if (computer && !computer.boatId) {
        this.attach(box.userId, box.requestKey, box.id)
      }
      // Someone woke or stopped it while Boat was being asked, so this answer is already old.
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
    this.sql('DELETE FROM computers WHERE boat_id IS NULL AND metered_at < ?', seenAt - 30 * 60_000)
    return toStop
  }

  /** Which computers to look at for signs of work, and which sleeping disks need their time renewed. */
  upkeep(): {
    toCheck: { id: string; userId: string; changedAt: number; needsTime: boolean }[]
    toRefresh: string[]
  } {
    const now = Date.now()
    this.noteMembers(now)
    const toCheck = this.sql(
      'SELECT * FROM computers WHERE is_on = 1 AND boat_id IS NOT NULL AND stops_at > ? AND changed_at < ?',
      now,
      now - IDLE_MS
    )
      .map(toComputer)
      .map(({ boatId, userId, changedAt, stopsAt }) => ({
        id: String(boatId),
        userId,
        changedAt,
        needsTime: stopsAt - now < LOW_TIME_MS
      }))
    const toRefresh = this.sql(
      `UPDATE computers SET changed_at = ? WHERE is_on = 0 AND boat_id IS NOT NULL AND changed_at < ?
       AND user_id IN (SELECT id FROM users WHERE MAX(period_end, member_until) > ?) RETURNING boat_id`,
      now,
      now - REFRESH_AFTER_MS,
      now - KEPT_AFTER_PLAN_MS
    ).map((row) => String(row.boat_id))
    return { toCheck, toRefresh }
  }

  /** False when its owner did something with it while it was being checked. */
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
    const reservedSeconds = on.reduce(
      (sum, box) => sum + secondsUsed({ ...box, meteredAt: now, now: box.stopsAt }),
      0
    )
    const ttlSeconds = allowedOnSeconds({
      size,
      requestedSeconds,
      includedSeconds: account.includedSeconds + account.extraSeconds,
      usedSeconds: account.usedSeconds,
      reservedSeconds
    })
    if (ttlSeconds === null) {
      return { ok: false, reason: 'out_of_hours' }
    }
    if (countsAsStart && !this.countStart(userId, Math.floor(now / DAY_MS))) {
      return { ok: false, reason: 'rate_limited' }
    }
    return { ok: true, ttlSeconds }
  }

  private countStart(userId: string, day: number): boolean {
    const [row] = this.sql(
      `UPDATE users SET starts = CASE WHEN starts_day = ? THEN starts + 1 ELSE 1 END, starts_day = ?
       WHERE id = ? RETURNING starts`,
      day,
      day,
      userId
    )
    const starts = Number(row?.starts)
    if (starts > FREE_STARTS_PER_DAY && starts <= MAX_STARTS_PER_DAY) {
      this.chargeSeconds(userId, EXTRA_START_SECONDS)
    }
    return starts <= MAX_STARTS_PER_DAY
  }

  protected settleAll(payerId: string, now: number): void {
    for (const computer of this.pooledComputers(payerId)) {
      this.settle(computer, now)
    }
  }

  private settle(computer: Computer, now: number): void {
    // Without a Boat id there is no machine yet, so nothing has been used.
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

  private setOn(boatId: string, meteredAt: number, stopsAt: number): void {
    this.sql(
      'UPDATE computers SET is_on = 1, metered_at = ?, stops_at = ?, changed_at = ? WHERE boat_id = ?',
      meteredAt,
      stopsAt,
      Date.now(),
      boatId
    )
  }

  protected computers(userId: string): Computer[] {
    return this.sql('SELECT * FROM computers WHERE user_id = ?', userId).map(toComputer)
  }
}
