import { DurableObject } from 'cloudflare:workers'
import {
  hashToken,
  LATER_USER_COLUMNS,
  randomToken,
  SCHEMA_SQL,
  TEAM_OF_SQL,
  toAccount,
  type Account,
  type Row
} from './ledger-rows'
import { bankExtraSeconds, isPlanId } from './plans'

const SESSION_MS = 90 * 24 * 3600_000
/** The app waits this long for the browser too. */
const CHECKOUT_MS = 60 * 60_000

/** Who people are, what they paid for, and how a browser hands a paid account back to the app. */
export class AccountStore extends DurableObject {
  constructor(ctx: DurableObjectState, env: Record<string, unknown>) {
    super(ctx, env)
    ctx.storage.sql.exec(SCHEMA_SQL)
    const columns = new Set(this.sql('PRAGMA table_info(users)').map((row) => row.name))
    for (const [name, type] of Object.entries(LATER_USER_COLUMNS)) {
      if (!columns.has(name)) {
        this.sql(`ALTER TABLE users ADD COLUMN ${name} ${type}`)
      }
    }
  }

  createOAuthState(desktopState: string): string | null {
    const now = Date.now()
    this.sql('DELETE FROM oauth_states WHERE expires_at < ?', now)
    const [count] = this.sql('SELECT COUNT(*) AS total FROM oauth_states')
    if (Number(count?.total) >= 10_000) {
      return null
    }
    const state = randomToken(24)
    this.sql('INSERT INTO oauth_states VALUES (?, ?, ?)', state, desktopState, now + 10 * 60_000)
    return state
  }

  protected pruneExpired(now: number): void {
    this.sql('DELETE FROM sessions WHERE expires_at < ?', now)
    this.sql('DELETE FROM oauth_states WHERE expires_at < ?', now)
    this.sql('DELETE FROM checkouts WHERE expires_at < ?', now)
  }

  consumeOAuthState(state: string): string | null {
    const [row] = this.sql('DELETE FROM oauth_states WHERE state = ? RETURNING *', state)
    return row && Number(row.expires_at) >= Date.now() ? String(row.desktop_state) : null
  }

  async signIn(githubId: string, handle: string): Promise<string> {
    const now = Date.now()
    const token = `cer_${randomToken(28)}`
    const tokenHash = await hashToken(token)
    const [user] = this.sql(
      `INSERT INTO users (id, github_id, handle, created_at) VALUES (?, ?, ?, ?)
       ON CONFLICT (github_id) DO UPDATE SET handle = excluded.handle RETURNING id`,
      `usr_${randomToken(12)}`,
      githubId,
      handle,
      now
    )
    this.sql('DELETE FROM sessions WHERE expires_at < ?', now)
    this.sql('INSERT INTO sessions VALUES (?, ?, ?)', tokenHash, String(user.id), now + SESSION_MS)
    return token
  }

  async accountForToken(token: string): Promise<Account | null> {
    const [row] = this.sql(
      `SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id
       WHERE token_hash = ? AND expires_at > ?`,
      await hashToken(token),
      Date.now()
    )
    return row ? this.withPlan(row) : null
  }

  /** Lets this browser pay for the account it just signed in to, then hand the app its session. */
  async createCheckoutLink(token: string, desktopState: string): Promise<string | null> {
    const account = await this.accountForToken(token)
    if (!account) {
      return null
    }
    // The app gets its own session after paying, so this one never leaves the server.
    await this.signOut(token)
    const now = Date.now()
    const link = randomToken(24)
    const linkHash = await hashToken(link)
    this.sql('DELETE FROM checkouts WHERE expires_at < ?', now)
    this.sql(
      'INSERT INTO checkouts VALUES (?, ?, ?, ?)',
      linkHash,
      account.id,
      desktopState,
      now + CHECKOUT_MS
    )
    return link
  }

  async checkoutAccount(link: string): Promise<Account | null> {
    const [row] = this.sql(
      `SELECT users.* FROM checkouts JOIN users ON users.id = checkouts.user_id
       WHERE link_hash = ? AND expires_at > ?`,
      await hashToken(link),
      Date.now()
    )
    return row ? this.withPlan(row) : null
  }

  /** Works once, and only for an account that has paid. */
  async finishCheckout(link: string): Promise<{ token: string; desktopState: string } | null> {
    const linkHash = await hashToken(link)
    const token = `cer_${randomToken(28)}`
    const tokenHash = await hashToken(token)
    const now = Date.now()
    const [row] = this.sql(
      'SELECT * FROM checkouts WHERE link_hash = ? AND expires_at > ?',
      linkHash,
      now
    )
    if (!row || !this.account(String(row.user_id))?.plan) {
      return null
    }
    this.sql('DELETE FROM checkouts WHERE link_hash = ?', linkHash)
    this.sql(
      'INSERT INTO sessions VALUES (?, ?, ?)',
      tokenHash,
      String(row.user_id),
      now + SESSION_MS
    )
    return { token, desktopState: String(row.desktop_state) }
  }

  /** People with a paid plan or seat. */
  customerCount(): number {
    const [row] = this.sql(
      'SELECT COALESCE(SUM(seats), 0) AS total FROM users WHERE plan IS NOT NULL AND period_end > ?',
      Date.now()
    )
    return Number(row.total)
  }

  /** Fleet-wide capacity counters for ops visibility; returns aggregates only, never user data. */
  capacitySnapshot(): {
    utcDay: number
    startsToday: number
    activeMachines: number
    keptMachines: number
    pendingMachines: number
    paidSeats: number
  } {
    const now = Date.now()
    const utcDay = Math.floor(now / (24 * 3600_000))
    const [startsRow] = this.sql(
      'SELECT COALESCE(SUM(starts), 0) AS total FROM users WHERE starts_day = ?',
      utcDay
    )
    const [activeRow] = this.sql(
      'SELECT COUNT(*) AS total FROM computers WHERE is_on = 1 AND boat_id IS NOT NULL AND stops_at > ?',
      now
    )
    const [keptRow] = this.sql('SELECT COUNT(*) AS total FROM computers WHERE boat_id IS NOT NULL')
    const [pendingRow] = this.sql('SELECT COUNT(*) AS total FROM computers WHERE boat_id IS NULL')
    return {
      utcDay,
      startsToday: Number(startsRow?.total ?? 0),
      activeMachines: Number(activeRow?.total ?? 0),
      keptMachines: Number(keptRow?.total ?? 0),
      pendingMachines: Number(pendingRow?.total ?? 0),
      paidSeats: this.customerCount()
    }
  }

  async signOut(token: string): Promise<void> {
    this.sql('DELETE FROM sessions WHERE token_hash = ?', await hashToken(token))
  }

  protected startsToday(userId: string, day: number): number {
    const [row] = this.sql('SELECT starts, starts_day FROM users WHERE id = ?', userId)
    return row && Number(row.starts_day) === day ? Number(row.starts) : 0
  }

  /** Each payment counts once, however many times Stripe tells us about it. */
  addExtraHours(userId: string, paymentId: string, seconds: number): void {
    const [added] = this.sql(
      'INSERT INTO extra_hours VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING RETURNING payment_id',
      paymentId,
      userId,
      seconds,
      Date.now()
    )
    if (added) {
      this.sql('UPDATE users SET extra_seconds = extra_seconds + ? WHERE id = ?', seconds, userId)
    }
  }

  /** Settles what the plan and the extra hours each paid for, before the month or the plan changes. */
  protected bankExtra(userId: string): void {
    // Read from the row: an account whose paid period just ended still used that plan's hours.
    const [row] = this.sql(
      'SELECT plan, used_seconds, included_seconds, extra_seconds FROM users WHERE id = ?',
      userId
    )
    if (isPlanId(row?.plan)) {
      const banked = bankExtraSeconds({
        usedSeconds: Number(row.used_seconds),
        includedSeconds: Number(row.included_seconds),
        extraSeconds: Number(row.extra_seconds)
      })
      this.sql(
        'UPDATE users SET used_seconds = ?, extra_seconds = ? WHERE id = ?',
        banked.usedSeconds,
        banked.extraSeconds,
        userId
      )
    }
  }

  protected account(userId: string): Account | null {
    const [row] = this.sql('SELECT * FROM users WHERE id = ?', userId)
    return row ? this.withPlan(row) : null
  }

  /** Their own plan if they pay for one, and otherwise their team's. */
  private withPlan(row: Row): Account {
    const own = toAccount(row)
    const [team] = own.plan ? [] : this.sql(TEAM_OF_SQL, own.githubId, Date.now())
    return team ? toAccount(row, team) : own
  }

  protected sql(query: string, ...values: (string | number | null)[]) {
    return this.ctx.storage.sql.exec(query, ...values).toArray()
  }
}
