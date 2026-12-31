import { ledgerOf, maySubscribe, seatsLeft, type Env } from './env'
import { openApp } from './auth'
import { errorResponse, jsonResponse, readBoundedText, readRecord, readString } from './http'
import type { Account } from './ledger-rows'
import {
  renderExpiredPage,
  renderNotOpenPage,
  renderPlansPage,
  renderStillPayingPage
} from './pages'
import { EXTRA_HOURS, isPlanId, MAX_TEAM_SEATS, MIN_TEAM_SEATS, PLANS, type PlanId } from './plans'
import { callStripe, isStripeSignatureValid, readSubscription } from './stripe'

const MAX_WEBHOOK_BYTES = 256 * 1024

export function planPrice(env: Env, plan: PlanId): string | undefined {
  return { cloud: env.STRIPE_PRICE_CLOUD, pro: env.STRIPE_PRICE_PRO, team: env.STRIPE_PRICE_TEAM }[
    plan
  ]
}

function planOf(env: Env, priceId: string): PlanId | null {
  return priceId ? (Object.keys(PLANS).find(isPlanPriced(env, priceId)) ?? null) : null
}

function isPlanPriced(env: Env, priceId: string): (id: string) => id is PlanId {
  return (id): id is PlanId => isPlanId(id) && planPrice(env, id) === priceId
}

/** `/plans/<link>` shows the plans, `/plans/<link>/<plan>` pays, `/plans/<link>/paid` opens the app. */
export async function handlePlans(url: URL, env: Env): Promise<Response> {
  const [, , link, step] = url.pathname.split('/')
  const account = link ? await ledgerOf(env).checkoutAccount(link) : null
  if (!account || !env.STRIPE_SECRET_KEY) {
    return renderExpiredPage()
  }
  if (step === 'paid') {
    await readPaidCheckout(url.searchParams.get('session_id') ?? '', account, env)
  }
  // Also catches someone who already paid and came back to the plans.
  const finished = await ledgerOf(env).finishCheckout(link)
  if (finished) {
    return openApp(finished.token, finished.desktopState)
  }
  if (step === 'paid') {
    return renderStillPayingPage()
  }
  if (!step) {
    return renderPlansPage(link, account.handle, Boolean(env.STRIPE_PRICE_TEAM))
  }
  const price = isPlanId(step) ? planPrice(env, step) : undefined
  const mostSeats = Math.min(MAX_TEAM_SEATS, await seatsLeft(env))
  const isFull = step === 'team' && mostSeats < MIN_TEAM_SEATS
  if (!price || isFull || !(await maySubscribe(env, account))) {
    return renderNotOpenPage(account.handle)
  }
  const session = await callStripe(
    env.STRIPE_SECRET_KEY,
    '/checkout/sessions',
    {
      mode: 'subscription',
      'line_items[0][price]': price,
      ...(step === 'team'
        ? {
            'line_items[0][quantity]': String(MIN_TEAM_SEATS),
            'line_items[0][adjustable_quantity][enabled]': 'true',
            'line_items[0][adjustable_quantity][minimum]': String(MIN_TEAM_SEATS),
            'line_items[0][adjustable_quantity][maximum]': String(mostSeats)
          }
        : { 'line_items[0][quantity]': '1' }),
      client_reference_id: account.id,
      'subscription_data[metadata][user_id]': account.id,
      success_url: `${env.APP_BASE_URL}/plans/${link}/paid?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${env.APP_BASE_URL}/plans/${link}`,
      ...(account.customerId ? { customer: account.customerId } : {})
    },
    // Clicking a plan twice opens the same payment, never a second subscription.
    `${link}-${step}`
  )
  const checkoutUrl = readString(session, 'url')
  if (!checkoutUrl) {
    return errorResponse(502, 'unavailable', 'Stripe didn’t return a checkout link. Try again.')
  }
  return Response.redirect(checkoutUrl, 303)
}

/** Stripe's own message can be slower than the person, so the payment is read as they return. */
async function readPaidCheckout(sessionId: string, account: Account, env: Env): Promise<void> {
  if (!env.STRIPE_SECRET_KEY || !/^cs_\w{8,200}$/.test(sessionId)) {
    return
  }
  const session = await callStripe(env.STRIPE_SECRET_KEY, `/checkout/sessions/${sessionId}`)
  const isTheirs = readString(session, 'client_reference_id') === account.id
  const subscriptionId = readString(session, 'subscription')
  if (isTheirs && session.payment_status === 'paid' && subscriptionId) {
    await syncSubscription(subscriptionId, env, env.STRIPE_SECRET_KEY)
  }
}

export async function syncSubscription(id: string, env: Env, secretKey: string): Promise<void> {
  if (!id) {
    return
  }
  const current = readSubscription(
    await callStripe(secretKey, `/subscriptions/${encodeURIComponent(id)}`)
  )
  if (current.userId) {
    await ledgerOf(env).applySubscription({
      userId: current.userId,
      subscriptionId: current.id,
      customerId: current.customerId,
      plan: current.isPaid ? planOf(env, current.priceId) : null,
      seats: current.seats,
      periodStart: current.periodStart,
      periodEnd: current.periodEnd
    })
  }
}

export async function buyExtraHours(account: Account, env: Env): Promise<Response> {
  if (!env.STRIPE_SECRET_KEY || !env.STRIPE_PRICE_EXTRA_HOURS || !account.plan) {
    return errorResponse(400, 'no_plan', 'Extra hours need a Ceruden Cloud plan.')
  }
  const session = await callStripe(env.STRIPE_SECRET_KEY, '/checkout/sessions', {
    mode: 'payment',
    'line_items[0][price]': env.STRIPE_PRICE_EXTRA_HOURS,
    'line_items[0][quantity]': '1',
    client_reference_id: account.id,
    'metadata[extra_hours_for]': account.payerId,
    success_url: `${env.APP_BASE_URL}/billing/closed`,
    cancel_url: `${env.APP_BASE_URL}/billing/closed`,
    ...(account.customerId ? { customer: account.customerId } : {})
  })
  return jsonResponse({ url: readString(session, 'url') })
}

/** Reads the checkout back from Stripe, so an event can't claim one that wasn't paid. */
async function syncCheckoutSession(id: string, env: Env, secretKey: string): Promise<void> {
  if (!id) {
    return
  }
  const session = await callStripe(secretKey, `/checkout/sessions/${encodeURIComponent(id)}`)
  if (session.payment_status !== 'paid') {
    return
  }
  if (session.mode === 'subscription') {
    await syncSubscription(readString(session, 'subscription'), env, secretKey)
    return
  }
  const userId = readString(readRecord(session.metadata), 'extra_hours_for')
  if (userId && session.mode === 'payment') {
    await ledgerOf(env).addExtraHours(userId, id, EXTRA_HOURS.seconds)
  }
}

export async function createPortal(account: Account, env: Env): Promise<Response> {
  if (!env.STRIPE_SECRET_KEY || !account.customerId) {
    return errorResponse(400, 'no_plan', 'You don’t pay for a Ceruden Cloud plan.')
  }
  const session = await callStripe(env.STRIPE_SECRET_KEY, '/billing_portal/sessions', {
    customer: account.customerId,
    return_url: `${env.APP_BASE_URL}/billing/closed`
  })
  return jsonResponse({ url: readString(session, 'url') })
}

/** An event only says which subscription changed; what it is now is always read back from Stripe. */
export async function handleStripeEvent(request: Request, env: Env): Promise<Response> {
  if (!env.STRIPE_WEBHOOK_SECRET || !env.STRIPE_SECRET_KEY) {
    return errorResponse(503, 'not_open', 'Billing isn’t set up.')
  }
  const payload = await readBoundedText(request, MAX_WEBHOOK_BYTES)
  if (payload === null) {
    return errorResponse(413, 'payload_too_large', 'Webhook payload too large.')
  }
  const signature = request.headers.get('stripe-signature') ?? ''
  if (!(await isStripeSignatureValid(payload, signature, env.STRIPE_WEBHOOK_SECRET))) {
    return errorResponse(400, 'bad_signature', 'Invalid signature.')
  }
  let event: Record<string, unknown>
  try {
    event = readRecord(JSON.parse(payload))
  } catch {
    return errorResponse(400, 'invalid_request', 'Invalid webhook JSON.')
  }
  const type = readString(event, 'type')
  const id = readString(readRecord(readRecord(event.data).object), 'id')
  if (type.startsWith('customer.subscription.')) {
    await syncSubscription(id, env, env.STRIPE_SECRET_KEY)
  } else if (/^checkout\.session\.(completed|async_payment_succeeded)$/.test(type)) {
    await syncCheckoutSession(id, env, env.STRIPE_SECRET_KEY)
  }
  return jsonResponse({ received: true })
}
