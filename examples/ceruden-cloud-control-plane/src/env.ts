import type { CloudLedger } from './ledger'
import type { Account } from './ledger-rows'
import { maxCustomers } from './plans'

export type Env = {
  LEDGER: DurableObjectNamespace<CloudLedger>
  APP_BASE_URL: string
  BOAT_API_BASE: string
  /** Sizes on our Boat plan, comma separated; `large` needs their $100 plan. */
  SIZES: string
  /** GitHub names that may subscribe, comma separated, or `*` for everyone. */
  MAY_SUBSCRIBE: string
  /** Starts a day our Boat plan includes: 200 on $20, 924 on $100, 1408 on $250, 8000 on $500. */
  BOAT_STARTS_PER_DAY: string
  STRIPE_PRICE_CLOUD?: string
  STRIPE_PRICE_PRO?: string
  /** $45 a month for each seat. Without it, Team isn't offered. */
  STRIPE_PRICE_TEAM?: string
  /** One payment of $10, for 100 extra hours. */
  STRIPE_PRICE_EXTRA_HOURS?: string
  BOAT_API_KEY?: string
  GITHUB_CLIENT_ID?: string
  GITHUB_CLIENT_SECRET?: string
  STRIPE_SECRET_KEY?: string
  STRIPE_WEBHOOK_SECRET?: string
  /** Optional bearer token enabling GET /v1/admin/capacity for operator quota visibility. */
  ADMIN_API_TOKEN?: string
}

export function ledgerOf(env: Env): DurableObjectStub<CloudLedger> {
  return env.LEDGER.get(env.LEDGER.idFromName('accounts'))
}

export async function maySubscribe(env: Env, account: Account): Promise<boolean> {
  const names = env.MAY_SUBSCRIBE.toLowerCase()
    .split(',')
    .map((name) => name.trim())
    .filter(Boolean)
  const isInvited = names.includes('*') || names.includes(account.handle.toLowerCase())
  return isInvited && (await seatsLeft(env)) > 0
}

export async function seatsLeft(env: Env): Promise<number> {
  const taken = await ledgerOf(env).customerCount()
  return Math.max(0, maxCustomers(Number(env.BOAT_STARTS_PER_DAY) || 0) - taken)
}
