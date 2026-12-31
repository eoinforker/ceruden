// Moving to a bigger plan, or changing a team's seats, on the card already on file.
import { planPrice, syncSubscription } from './billing'
import { ledgerOf, seatsLeft, type Env } from './env'
import { errorResponse, jsonResponse, readJsonBody, readString } from './http'
import type { Account } from './ledger-rows'
import { isPlanId, MAX_TEAM_SEATS, MIN_TEAM_SEATS, monthlyDollars, PLANS } from './plans'
import { callStripe, readSubscription, StripeError } from './stripe'

const ORDER = Object.keys(PLANS)

export async function changePlan(request: Request, account: Account, env: Env): Promise<Response> {
  const body = await readJsonBody(request)
  const plan = readString(body, 'plan')
  const secretKey = env.STRIPE_SECRET_KEY
  const price = isPlanId(plan) ? planPrice(env, plan) : undefined
  if (!account.plan || !account.subscriptionId || account.payerId !== account.id || !secretKey) {
    return errorResponse(403, 'no_plan', 'Only the person who pays for this plan can change it.')
  }
  if (!isPlanId(plan) || !price || ORDER.indexOf(plan) < ORDER.indexOf(account.plan)) {
    return errorResponse(400, 'invalid_request', 'That plan can’t be switched to from here.')
  }
  const seats = plan === 'team' ? Number(body.seats) : 1
  const people = plan === 'team' ? (await ledgerOf(env).people(account.id)).length + 1 : 1
  if (plan === 'team') {
    if (!Number.isInteger(seats) || seats < MIN_TEAM_SEATS || seats > MAX_TEAM_SEATS) {
      const range = `${MIN_TEAM_SEATS} to ${MAX_TEAM_SEATS}`
      return errorResponse(400, 'invalid_request', `A team has ${range} seats.`)
    }
    if (seats < people) {
      return errorResponse(409, 'seats_taken', 'Remove someone from the team first.')
    }
  }
  if (plan === account.plan && seats === account.seats) {
    return jsonResponse({ ok: true })
  }
  if (seats - account.seats > (await seatsLeft(env))) {
    return errorResponse(409, 'full', 'We don’t have room for that many yet. Try fewer seats.')
  }
  const path = `/subscriptions/${encodeURIComponent(account.subscriptionId)}`
  const current = readSubscription(await callStripe(secretKey, path))
  const costsMore = monthlyDollars(plan, seats) > monthlyDollars(account.plan, account.seats)
  try {
    await callStripe(secretKey, path, {
      'items[0][id]': current.itemId,
      'items[0][price]': price,
      'items[0][quantity]': String(seats),
      // More is paid for now or it doesn't happen. Less starts with the next payment, as its hours are spent.
      proration_behavior: costsMore ? 'always_invoice' : 'none',
      payment_behavior: 'error_if_incomplete'
    })
  } catch (error) {
    if (error instanceof StripeError && error.status === 402) {
      return errorResponse(402, 'card_refused', 'Your card was refused. Nothing has changed.')
    }
    throw error
  }
  await syncSubscription(account.subscriptionId, env, secretKey)
  return jsonResponse({ ok: true })
}
