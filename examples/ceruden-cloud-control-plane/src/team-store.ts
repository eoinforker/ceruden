import { AccountStore } from './accounts'
import { toComputer, type Computer } from './ledger-rows'
import { includedAfterChange, PLANS, type PlanId } from './plans'

export type TeamPerson = {
  githubId: string
  handle: string
  hasJoined: boolean
  usedHours: number
}

/** What each account pays for, and who has a seat on whose team. A team is its owner's account. */
export abstract class TeamStore extends AccountStore {
  protected abstract settleAll(payerId: string, now: number): void

  /** Mirrors what Stripe says now, so repeated or late events change nothing. */
  applySubscription(args: {
    userId: string
    subscriptionId: string
    customerId: string
    plan: PlanId | null
    seats: number
    periodStart: number
    periodEnd: number
  }): void {
    const current = this.account(args.userId)
    if (!current || (args.plan === null && current.subscriptionId !== args.subscriptionId)) {
      return
    }
    const now = Date.now()
    this.settleAll(args.userId, now)
    this.bankExtra(args.userId)
    const [before] = this.sql('SELECT * FROM users WHERE id = ?', args.userId)
    const isNewPeriod = Number(before.period_start) < args.periodStart
    // Unpaid for now: what they had stays on the books, in case the payment comes through.
    const seats = args.plan ? args.seats : Number(before.seats)
    const fullSeconds = args.plan
      ? PLANS[args.plan].includedSeconds * seats
      : Number(before.full_seconds)
    this.sql(
      `UPDATE users SET customer_id = ?, subscription_id = ?, plan = ?, seats = ?, used_seconds = ?,
       included_seconds = ?, full_seconds = ?, period_start = MAX(period_start, ?), period_end = ?
       WHERE id = ?`,
      args.customerId,
      args.subscriptionId,
      args.plan,
      seats,
      isNewPeriod ? 0 : Number(before.used_seconds),
      includedAfterChange({
        ...args,
        now,
        isNewPeriod,
        fullSeconds,
        before: {
          includedSeconds: Number(before.included_seconds),
          fullSeconds: Number(before.full_seconds)
        }
      }),
      fullSeconds,
      args.periodStart,
      args.periodEnd,
      args.userId
    )
    if (isNewPeriod) {
      this.sql('UPDATE team_people SET used_seconds = 0 WHERE team_id = ?', args.userId)
    }
  }

  people(teamId: string): TeamPerson[] {
    this.settleAll(teamId, Date.now())
    return this.sql(
      `SELECT team_people.*, users.id AS user_id FROM team_people
       LEFT JOIN users ON users.github_id = team_people.github_id
       WHERE team_id = ? ORDER BY team_people.rowid`,
      teamId
    ).map((row) => ({
      githubId: String(row.github_id),
      handle: String(row.handle),
      hasJoined: row.user_id !== null,
      usedHours: Number(row.used_seconds) / 3600
    }))
  }

  addPerson(teamId: string, githubId: string, handle: string): 'ok' | 'self' | 'no_seat' {
    const team = this.account(teamId)
    if (team?.githubId === githubId) {
      return 'self'
    }
    const people = this.sql('SELECT github_id FROM team_people WHERE team_id = ?', teamId)
    const isOnTeam = people.some((row) => row.github_id === githubId)
    if (!isOnTeam && people.length >= (team?.seats ?? 0) - 1) {
      return 'no_seat'
    }
    this.sql(
      `INSERT INTO team_people VALUES (?, ?, ?, 0)
       ON CONFLICT (team_id, github_id) DO UPDATE SET handle = excluded.handle`,
      teamId,
      githubId,
      handle
    )
    return 'ok'
  }

  /** Their computers are stopped at the next check, and kept a month in case they come back. */
  removePerson(teamId: string, githubId: string): void {
    this.settleAll(teamId, Date.now())
    this.sql('DELETE FROM team_people WHERE team_id = ? AND github_id = ?', teamId, githubId)
    this.sql('UPDATE users SET member_until = ? WHERE github_id = ?', Date.now(), githubId)
  }

  protected chargeSeconds(userId: string, seconds: number): void {
    const account = this.account(userId)
    const payerId = account?.payerId ?? userId
    this.sql('UPDATE users SET used_seconds = used_seconds + ? WHERE id = ?', seconds, payerId)
    if (account && payerId !== userId) {
      this.sql(
        'UPDATE team_people SET used_seconds = used_seconds + ? WHERE team_id = ? AND github_id = ?',
        seconds,
        payerId,
        account.githubId
      )
    }
  }

  /** Every computer that runs on this account's hours: its owner's, and those of its team. */
  protected pooledComputers(payerId: string): Computer[] {
    const ids = this.sql(
      `SELECT users.id FROM team_people JOIN users ON users.github_id = team_people.github_id
       WHERE team_id = ?`,
      payerId
    ).map((row) => String(row.id))
    return [payerId, ...ids.filter((id) => this.account(id)?.payerId === payerId)].flatMap((id) =>
      this.computers(id)
    )
  }

  /** Notes who is on a paid team now, so their files last a month past the end of it. */
  protected noteMembers(now: number): void {
    this.sql(
      `UPDATE users SET member_until = ? WHERE github_id IN (
         SELECT person.github_id FROM team_people AS person JOIN users AS team
         ON team.id = person.team_id WHERE team.plan = 'team' AND team.period_end > ?)`,
      now,
      now
    )
  }

  protected computers(userId: string): Computer[] {
    return this.sql('SELECT * FROM computers WHERE user_id = ?', userId).map(toComputer)
  }
}
