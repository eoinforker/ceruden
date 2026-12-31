// Runs the real Worker against stand-ins for GitHub, Stripe and Boat. `npm test`.
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'
import { Miniflare } from 'miniflare'

const BASE = 'https://cloud.test'
const HOUR = 3600
const boat = { machines: new Map(), calls: [], next: 1, failNext: null, activity: 'busy' }
const stripe = new Map()
const gitHubPeople = { ola: 31, pam: 32, quin: 33 }
let cardWorks = true
let gitHubUser = { id: 1, login: 'ana' }
let mf

const json = (body, status = 200) => Response.json(body, { status })

async function outbound(request) {
  const url = new URL(request.url)
  if (url.host === 'github.com') {
    return json({ access_token: 'gho_test' })
  }
  if (url.host === 'api.github.com') {
    const named = gitHubPeople[url.pathname.split('/users/')[1]]
    if (url.pathname !== '/user') {
      return named ? json({ id: named, login: url.pathname.slice(7), type: 'User' }) : json({}, 404)
    }
    return json(gitHubUser)
  }
  if (url.host === 'api.stripe.com') {
    const subscription = stripe.get(url.pathname.split('/').at(-1))
    if (request.method === 'POST' && subscription) {
      const form = new URLSearchParams(await request.text())
      stripe.set('last change', form.get('proration_behavior'))
      if (!cardWorks) {
        return json({ error: { type: 'card_error' } }, 402)
      }
      const [item] = subscription.items.data
      assert.equal(form.get('items[0][id]'), item.id)
      item.price.id = form.get('items[0][price]')
      item.quantity = Number(form.get('items[0][quantity]'))
      return json(subscription)
    }
    if (request.method === 'POST') {
      const form = new URLSearchParams(await request.text())
      const key = request.headers.get('idempotency-key') ?? `once_${stripe.size}`
      const id = `cs_${key.replaceAll('-', '_')}`
      stripe.set(id, {
        client_reference_id: form.get('client_reference_id'),
        payment_status: 'unpaid',
        mode: form.get('mode'),
        metadata: { extra_hours_for: form.get('metadata[extra_hours_for]') },
        price: form.get('line_items[0][price]'),
        success: form.get('success_url').replace('{CHECKOUT_SESSION_ID}', id)
      })
      return json({ url: `https://checkout.stripe.com/${id}` })
    }
    return json(stripe.get(url.pathname.split('/').at(-1)))
  }
  assert.equal(url.host, 'boat.dev')
  assert.equal(request.headers.get('authorization'), 'Bearer boat_secret')
  const path = url.pathname.replace('/api/v1', '')
  const body = request.method === 'POST' || request.method === 'PATCH' ? await request.json() : null
  boat.calls.push(`${request.method} ${path}`)
  if (boat.failNext) {
    const status = boat.failNext
    boat.failNext = null
    return json({ code: 'boom', message: 'Boat trouble' }, status)
  }
  if (path === '/sandboxes' && request.method === 'POST') {
    const key = request.headers.get('idempotency-key')
    const made = [...boat.machines.values()].find((machine) => machine.key === key)
    const machine = made ?? {
      id: `sb_${boat.next++}`,
      key,
      state: 'ready',
      type: body.type,
      labels: body.labels,
      ttl: body.ttlSeconds,
      noEnv: body.noEnv,
      cost: { dollars: 9 }
    }
    boat.machines.set(machine.id, machine)
    return json({ sandbox: machine })
  }
  if (path === '/sandboxes') {
    return json({ sandboxes: [...boat.machines.values()] })
  }
  const [, , id, action] = path.split('/')
  const machine = boat.machines.get(id)
  if (!machine) {
    return json({ code: 'not_found', message: 'No' }, 404)
  }
  if (request.method === 'DELETE') {
    boat.machines.delete(id)
  }
  if (action === 'stop') {
    machine.state = 'archived'
  }
  if (action === 'commands') {
    return json({ exitCode: 0, stdout: `${boat.activity}\n` })
  }
  if (action === 'resume') {
    assert.deepEqual([body.noEnv, body.keepFiles], [true, true])
  }
  if (action === 'resume' || request.method === 'PATCH') {
    machine.state = 'ready'
    machine.ttl = body.ttlSeconds
  }
  return json({ sandbox: machine, exitCode: 0 })
}

const call = (path, { token, method = 'GET', body, headers = {} } = {}) =>
  mf.dispatchFetch(`${BASE}${path}`, {
    method,
    redirect: 'manual',
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) })
  })

/** Changes the books directly, to stand in for time passing. */
async function editBooks(statements) {
  const namespace = await mf.getDurableObjectNamespace('LEDGER')
  const stub = namespace.get(namespace.idFromName('accounts'))
  for (const statement of statements(Date.now())) {
    await stub.runForTest(statement)
  }
}

async function reachPlans(id, login) {
  gitHubUser = { id, login }
  const start = await call('/auth/github?state=desktop-state-1234567890')
  const state = new URL(start.headers.get('location')).searchParams.get('state')
  const done = await call(`/auth/github/callback?code=c&state=${state}`)
  const replay = await call(`/auth/github/callback?code=c&state=${state}`)
  assert.match(await replay.text(), /expired/)
  return done
}

async function choose(done, plan) {
  const plans = new URL(done.headers.get('location')).pathname
  const paying = await call(`${plans}/${plan}`)
  const sessionId = paying.headers.get('location').split('/').at(-1)
  return { plans, sessionId, back: new URL(stripe.get(sessionId).success) }
}

/** Pays the way a person does: GitHub, a plan, Stripe, then back to the app. */
async function join(id, login, plan = 'cloud') {
  const { sessionId, back } = await choose(await reachPlans(id, login), plan)
  const session = stripe.get(sessionId)
  const userId = session.client_reference_id
  setSubscription(userId, session.price)
  Object.assign(session, { payment_status: 'paid', subscription: `sub_${userId}` })
  const page = await (await call(back.pathname + back.search)).text()
  return { token: /t=(cer_[0-9a-f]{56})/.exec(page)[1], userId, back, page }
}

function sendStripeEvent(id, secret = 'whsec', type = 'customer.subscription.updated') {
  const body = JSON.stringify({
    id: 'evt',
    type,
    data: { object: { id } }
  })
  const at = Math.floor(Date.now() / 1000)
  const signature = createHmac('sha256', secret).update(`${at}.${body}`).digest('hex')
  return call('/v1/billing/webhook', {
    method: 'POST',
    body,
    headers: { 'stripe-signature': `t=${at},v1=${signature}` }
  })
}

function setSubscription(userId, price, changes = {}) {
  const now = Math.floor(Date.now() / 1000)
  stripe.set(`sub_${userId}`, {
    id: `sub_${userId}`,
    customer: `cus_${userId}`,
    status: 'active',
    metadata: { user_id: userId },
    items: {
      data: [
        {
          id: `si_${userId}`,
          quantity: 1,
          price: { id: price },
          current_period_start: now - 10,
          current_period_end: now + 30 * 24 * HOUR,
          ...changes.item
        }
      ]
    },
    ...changes.subscription
  })
}

const create = (token, key, ttlSeconds = HOUR, type = 'default') =>
  call('/v1/boat/sandboxes', {
    token,
    method: 'POST',
    headers: { 'idempotency-key': key },
    body: { type, ttlSeconds, labels: { ceruden: key, 'ceruden-cloud-user': 'usr_someone' } }
  })
const codeOf = async (response) => [response.status, (await response.json()).code]
const runCron = async () => (await mf.getWorker()).scheduled({ cron: '*/5 * * * *' })

before(async () => {
  const bundle = await build({
    stdin: {
      contents: `
        import { CloudLedger as Ledger } from './src/index.ts'
        export { default } from './src/index.ts'
        export class CloudLedger extends Ledger {
          runForTest(query) { this.ctx.storage.sql.exec(query) }
        }`,
      resolveDir: process.cwd()
    },
    bundle: true,
    format: 'esm',
    write: false,
    external: ['cloudflare:workers']
  })
  mf = new Miniflare({
    modules: true,
    script: bundle.outputFiles[0].text,
    compatibilityDate: '2026-04-01',
    durableObjects: { LEDGER: { className: 'CloudLedger', useSQLite: true } },
    outboundService: outbound,
    bindings: {
      APP_BASE_URL: BASE,
      BOAT_API_BASE: 'https://boat.dev/api/v1',
      SIZES: 'small,default',
      BOAT_STARTS_PER_DAY: '240',
      MAY_SUBSCRIBE: 'ana,ben,cat,dan,eve,fay,gus,hal,ivy,late,ned',
      STRIPE_PRICE_CLOUD: 'price_cloud',
      STRIPE_PRICE_PRO: 'price_pro',
      STRIPE_PRICE_TEAM: 'price_team',
      STRIPE_PRICE_EXTRA_HOURS: 'price_extra',
      BOAT_API_KEY: 'boat_secret',
      GITHUB_CLIENT_ID: 'id',
      GITHUB_CLIENT_SECRET: 'secret',
      STRIPE_SECRET_KEY: 'sk',
      STRIPE_WEBHOOK_SECRET: 'whsec'
    }
  })
})
after(() => mf.dispose())

test('no session and no computer until someone has paid', async () => {
  assert.equal((await call('/v1/boat/sandboxes')).status, 401)
  assert.equal((await call('/v1/me', { token: `cer_${'0'.repeat(56)}` })).status, 401)
  const notInvited = await reachPlans(10, 'zed')
  assert.doesNotMatch(await notInvited.text(), /cer_/)

  const done = await reachPlans(11, 'ana')
  const { back, plans, sessionId } = await choose(done, 'pro')
  assert.equal((await choose(done, 'pro')).sessionId, sessionId)
  for (const path of [plans, back.pathname, back.pathname + back.search]) {
    assert.doesNotMatch(await (await call(path)).text(), /cer_/, path)
  }
  assert.equal(boat.machines.size, 0)
})

test('someone else’s payment doesn’t open an account', async () => {
  const paid = await join(12, 'ana')
  const mine = await choose(await reachPlans(13, 'ben'), 'cloud')
  const borrowed = await call(mine.back.pathname + paid.back.search)
  assert.doesNotMatch(await borrowed.text(), /cer_/)
})

test('after paying the app gets its session once, and later sign-ins skip the plans', async () => {
  const { back, page, userId } = await join(14, 'ana', 'pro')
  assert.match(page, /ceruden:\/\/cloud\/auth\?t=cer_[0-9a-f]{56}&amp;s=desktop-state-1234567890/)
  assert.match(await (await call(back.pathname + back.search)).text(), /expired/)
  const again = await (await reachPlans(14, 'ana')).text()
  const token = /t=(cer_[0-9a-f]{56})/.exec(again)[1]
  const me = await (await call('/v1/me', { token })).json()
  assert.deepEqual([me.userId, me.plan, me.includedHours], [userId, 'pro', 600])
})

test('forged payment events are refused', async () => {
  assert.equal((await sendStripeEvent('sub_x', 'wrong')).status, 400)
})

test('one account can never see, use or take over another’s computer', async () => {
  const ana = await join(1, 'ana')
  const ben = await join(2, 'ben')
  const { sandbox } = await (await create(ana.token, 'request-ana-1')).json()
  assert.equal(sandbox.cost, undefined)
  const real = boat.machines.get(sandbox.id)
  assert.equal(real.labels['ceruden-cloud-user'], ana.userId)
  // Boat would otherwise put our own logins on it.
  assert.equal(real.noEnv, true)

  for (const [method, action] of [
    ['GET', ''],
    ['PATCH', ''],
    ['DELETE', ''],
    ['POST', '/stop'],
    ['POST', '/resume'],
    ['POST', '/sshkey'],
    ['POST', '/commands'],
    ['POST', '/files/upload-url']
  ]) {
    const path = `/v1/boat/sandboxes/${sandbox.id}${action}`
    const body = method === 'POST' || method === 'PATCH' ? { ttlSeconds: 600 } : undefined
    const stolen = await call(path, { token: ben.token, method, body })
    assert.equal(stolen.status, 404, `${method} ${action}`)
  }
  const list = await (await call('/v1/boat/sandboxes', { token: ben.token })).json()
  assert.deepEqual(list.sandboxes, [])
  // The same request key from someone else makes a different computer.
  const other = await (await create(ben.token, 'request-ana-1')).json()
  assert.notEqual(other.sandbox.id, sandbox.id)
  const traversal = await call(`/v1/boat/sandboxes/..%2F..%2Fme`, { token: ana.token })
  assert.equal(traversal.status, 404)
})

test('a retried create makes one computer, and a refused one gives its hours back', async () => {
  const { token } = await join(3, 'cat')
  boat.failNext = 500
  assert.equal((await create(token, 'request-cat-1', 24 * HOUR)).status, 500)
  const first = await (await create(token, 'request-cat-1', 24 * HOUR)).json()
  const second = await (await create(token, 'request-cat-1', 24 * HOUR)).json()
  assert.equal(first.sandbox.id, second.sandbox.id)
  boat.failNext = 422
  assert.equal((await create(token, 'request-cat-2', 24 * HOUR)).status, 422)
  assert.equal((await (await call('/v1/me', { token })).json()).on, 1)
})

test('computers that are on can never add up to more than the month’s hours', async () => {
  const { token } = await join(4, 'dan', 'pro')
  // Ten at a time for up to 4 hours each, and the eleventh is refused.
  const all = await Promise.all(
    Array.from({ length: 11 }, (_, index) => create(token, `request-dan-${index}`, 90 * HOUR))
  )
  const made = all.filter(({ status }) => status === 200)
  assert.equal(made.length, 10)
  for (const response of made) {
    const { sandbox } = await response.json()
    assert.equal(boat.machines.get(sandbox.id).ttl, 4 * HOUR)
  }
  const refused = all.find(({ status }) => status !== 200)
  assert.deepEqual(await codeOf(refused), [429, 'limit_reached'])
  assert.deepEqual(await codeOf(await create(token, 'request-dan-big', HOUR, 'xlarge')), [
    400,
    'machine_class_plan_required'
  ])
})

test('extra hours count once per payment, come after the plan’s, and outlast the month', async () => {
  const { token, userId } = await join(20, 'gus')
  const me = async () => (await call('/v1/me', { token })).json()
  const buying = await call('/v1/billing/extra-hours', { token, method: 'POST' })
  const paymentId = (await buying.json()).url.split('/').at(-1)
  const paid = () => sendStripeEvent(paymentId, 'whsec', 'checkout.session.completed')
  await paid()
  assert.equal((await me()).extraHours, 0)
  stripe.get(paymentId).payment_status = 'paid'
  await paid()
  await paid()
  assert.equal((await me()).extraHours, 100)

  const setUsed = (hours) =>
    editBooks(() => [`UPDATE users SET used_seconds = ${hours * HOUR} WHERE id = '${userId}'`])
  await setUsed(230)
  const box = (await (await create(token, 'request-gus-1')).json()).sandbox.id
  await call(`/v1/boat/sandboxes/${box}`, { token, method: 'DELETE' })
  const now = Math.floor(Date.now() / 1000)
  setSubscription(userId, 'price_cloud', { item: { current_period_start: now } })
  await sendStripeEvent(`sub_${userId}`)
  await sendStripeEvent(`sub_${userId}`)
  const { usedHours, extraHours } = await me()
  assert.equal(usedHours, 0)
  assert.ok(Math.abs(extraHours - 70) < 0.01, String(extraHours))
  await setUsed(270)
  assert.deepEqual(await codeOf(await create(token, 'request-gus-2')), [402, 'out_of_hours'])
})

test('a team shares its owner’s hours, and only paid seats let people in', async () => {
  const owner = await join(30, 'ned', 'pro')
  const me = async (token) => (await call('/v1/me', { token })).json()
  const post = (path, body, token = owner.token) => call(path, { token, method: 'POST', body })
  const invite = (handle) => post('/v1/team/people', { handle })
  const change = (body, token) => post('/v1/billing/plan', body, token)
  const signIn = async (id, login) =>
    /t=(cer_[0-9a-f]{56})/.exec(await (await reachPlans(id, login)).text())?.[1]

  assert.deepEqual(await codeOf(await invite('ola')), [403, 'no_team'])
  assert.equal(await signIn(31, 'ola'), undefined)
  // Halfway through the month, half of the added hours come with it.
  const now = Math.floor(Date.now() / 1000)
  const half = {
    current_period_start: now - 15 * 24 * HOUR,
    current_period_end: now + 15 * 24 * HOUR
  }
  await editBooks(() => [
    `UPDATE users SET period_start = ${half.current_period_start * 1000} WHERE id = '${owner.userId}'`
  ])
  setSubscription(owner.userId, 'price_pro', { item: half })
  cardWorks = false
  assert.deepEqual(await codeOf(await change({ plan: 'team', seats: 2 })), [402, 'card_refused'])
  assert.equal((await me(owner.token)).plan, 'pro')
  cardWorks = true
  assert.equal((await change({ plan: 'team', seats: 2 })).status, 200)
  assert.equal(stripe.get('last change'), 'always_invoice')
  assert.equal(Math.round((await me(owner.token)).includedHours), 800)

  assert.deepEqual(await codeOf(await invite('nobody-at-all')), [404, 'no_person'])
  assert.deepEqual(await codeOf(await invite('../user')), [400, 'invalid_request'])
  assert.equal((await invite('@ola')).status, 200)
  assert.deepEqual(await codeOf(await invite('pam')), [409, 'no_seat'])
  assert.equal(await signIn(32, 'pam'), undefined)
  // Someone else who takes the name later is not the person who was invited.
  assert.equal(await signIn(999, 'ola'), undefined)
  const ola = await signIn(31, 'ola')
  const hers = await me(ola)
  assert.deepEqual([hers.plan, hers.teamOf], ['team', 'ned'])
  assert.deepEqual(await codeOf(await change({ plan: 'team', seats: 9 }, ola)), [403, 'no_plan'])
  assert.equal((await call('/v1/team', { token: ola })).status, 403)

  // Her computer runs on the team's hours, and the owner can't reach it.
  const { sandbox } = await (await create(ola, 'request-ola-1')).json()
  await editBooks((at) => [
    `UPDATE computers SET metered_at = ${at - HOUR * 1000} WHERE boat_id = '${sandbox.id}'`
  ])
  assert.ok((await me(owner.token)).usedHours >= 1)
  const { people } = await (await call('/v1/team', { token: owner.token })).json()
  assert.deepEqual(
    [people[0].handle, people[0].hasJoined, Math.round(people[0].usedHours)],
    ['ola', true, 1]
  )
  const path = `/v1/boat/sandboxes/${sandbox.id}`
  assert.equal((await call(path, { token: owner.token })).status, 404)
  // What her computer could still use is set aside for everyone.
  await editBooks(() => [
    `UPDATE users SET used_seconds = included_seconds - ${HOUR} WHERE id = '${owner.userId}'`
  ])
  assert.deepEqual(await codeOf(await create(owner.token, 'request-ned-1')), [402, 'out_of_hours'])

  // Fewer seats give no money and take no hours back, or a month could be used and then refunded.
  assert.equal((await change({ plan: 'team', seats: 3 })).status, 200)
  const before = (await me(owner.token)).includedHours
  assert.equal((await change({ plan: 'team', seats: 2 })).status, 200)
  assert.equal(stripe.get('last change'), 'none')
  assert.equal((await me(owner.token)).includedHours, before)

  assert.equal(
    (await call('/v1/team/people/31', { token: owner.token, method: 'DELETE' })).status,
    200
  )
  assert.equal((await me(ola)).plan, null)
  await editBooks((at) => [
    `UPDATE computers SET changed_at = ${at - HOUR * 1000} WHERE boat_id = '${sandbox.id}'`
  ])
  await runCron()
  assert.equal(boat.machines.get(sandbox.id).state, 'archived')

  assert.equal((await invite('pam')).status, 200)
  const pam = await signIn(32, 'pam')
  assert.equal((await me(pam)).plan, 'team')
  setSubscription(owner.userId, 'price_team', {
    item: { ...half, quantity: 2 },
    subscription: { status: 'canceled' }
  })
  await sendStripeEvent(`sub_${owner.userId}`)
  assert.equal((await me(pam)).plan, null)
})

test('a sleeping computer can’t be used until it is woken on paid hours', async () => {
  const { token } = await join(5, 'eve')
  const { sandbox } = await (await create(token, 'request-eve-1')).json()
  const path = `/v1/boat/sandboxes/${sandbox.id}`
  const post = (action) => call(path + action, { token, method: 'POST', body: { ttlSeconds: 600 } })
  assert.equal((await post('/commands')).status, 200)
  assert.equal((await post('/stop')).status, 200)
  assert.deepEqual(await codeOf(await post('/commands')), [409, 'asleep'])
  assert.deepEqual(await codeOf(await post('/sshkey')), [409, 'asleep'])
  // Sleeping keeps the machine: its disk is what the customer’s work is on.
  assert.ok(boat.machines.has(sandbox.id))
  assert.equal((await post('/resume')).status, 200)
  assert.equal((await post('/commands')).status, 200)
})

test('an unpaid plan starts nothing new, and a check leaves paid computers alone', async () => {
  const { token, userId } = await join(6, 'fay')
  const { sandbox } = await (await create(token, 'request-fay-1')).json()
  await runCron()
  assert.equal(boat.machines.get(sandbox.id).state, 'ready')
  setSubscription(userId, 'price_cloud', { subscription: { status: 'past_due' } })
  assert.equal((await sendStripeEvent(`sub_${userId}`)).status, 200)
  assert.equal((await (await call('/v1/me', { token })).json()).plan, null)
  assert.deepEqual(await codeOf(await create(token, 'request-fay-2')), [402, 'no_plan'])
})

test('a computer sleeps once its work is done, and a busy one gets more time', async () => {
  const { token, userId } = await join(8, 'hal')
  const { sandbox } = await (await create(token, 'request-hal-1')).json()
  const machine = boat.machines.get(sandbox.id)
  const setTimes = (minutesSinceChange, minutesLeft) =>
    editBooks((now) => [
      `UPDATE computers SET changed_at = ${now - minutesSinceChange * 60_000}, metered_at = ${now},
       stops_at = ${now + minutesLeft * 60_000} WHERE boat_id = '${sandbox.id}'`
    ])
  const readAccount = async () => (await call('/v1/me', { token })).json()

  boat.activity = 'idle'
  await setTimes(20, 200)
  await runCron()
  assert.equal(machine.state, 'ready', 'too soon to call it idle')

  boat.activity = 'busy'
  await setTimes(200, 40)
  await runCron()
  assert.deepEqual([machine.state, machine.ttl], ['ready', 4 * HOUR])

  boat.activity = 'no idea'
  await setTimes(60, 200)
  await runCron()
  assert.equal(machine.state, 'ready', 'an unclear answer leaves it on')

  boat.activity = 'idle'
  await runCron()
  assert.equal(machine.state, 'archived')
  const asleep = await readAccount()
  assert.equal(asleep.on, 0)

  // A disk asleep for twelve days is woken briefly, at no cost to its owner, then sleeps again.
  await setTimes(12 * 24 * 60, -1000)
  await runCron()
  assert.deepEqual([machine.state, machine.ttl], ['ready', 120])
  const waking = await call(`/v1/boat/sandboxes/${sandbox.id}`, { token })
  assert.equal((await waking.json()).sandbox.state, 'archiving')
  await setTimes(5, -1000)
  await runCron()
  assert.equal(machine.state, 'archived')
  assert.equal((await readAccount()).usedHours, asleep.usedHours)

  // A month after someone leaves, it is no longer renewed.
  await editBooks((now) => [
    `UPDATE users SET period_end = ${now - 31 * 24 * HOUR * 1000} WHERE id = '${userId}'`
  ])
  await setTimes(12 * 24 * 60, -1000)
  await runCron()
  assert.equal(machine.state, 'archived')
  boat.activity = 'busy'
})

test('starting a computer over and over costs hours, then stops for the day', async () => {
  const { token } = await join(9, 'ivy')
  const { sandbox } = await (await create(token, 'request-ivy-1')).json()
  const post = (action) =>
    call(`/v1/boat/sandboxes/${sandbox.id}${action}`, { token, method: 'POST', body: {} })
  const statuses = []
  for (let index = 0; index < 20; index += 1) {
    await post('/stop')
    statuses.push((await post('/resume')).status)
  }
  assert.deepEqual(statuses, [...Array(19).fill(200), 429])
  const { usedHours } = await (await call('/v1/me', { token })).json()
  assert.ok(usedHours >= 10 && usedHours < 10.1, `${usedHours}`)
})

test('computers nobody’s books know about are stopped', async () => {
  boat.machines.set('sb_stray', {
    id: 'sb_stray',
    state: 'ready',
    labels: { ceruden: 'lost', 'ceruden-cloud-user': 'usr_gone' }
  })
  boat.machines.set('sb_mine', { id: 'sb_mine', state: 'ready', labels: {} })
  await runCron()
  assert.equal(boat.machines.get('sb_stray').state, 'archived')
  assert.equal(boat.machines.get('sb_mine').state, 'ready')
})

test('signing out ends the session', async () => {
  const { token } = await join(7, 'gus')
  assert.equal((await call('/v1/session', { token, method: 'DELETE' })).status, 200)
  assert.equal((await call('/v1/me', { token })).status, 401)
})

test('extra starts cannot overspend remaining hours, missing Boat machines are reaped, and failed disk refreshes retry', async () => {
  const { token, userId } = await join(40, 'ana')
  const { sandbox } = await (await create(token, 'request-ana-cap')).json()
  await call(`/v1/boat/sandboxes/${sandbox.id}/stop`, { token, method: 'POST', body: {} })
  // Simulate 10 starts used today and only 30 minutes left: start #11 needs 1h penalty + min TTL.
  const today = Math.floor(Date.now() / (24 * HOUR * 1000))
  await editBooks(() => [
    `UPDATE users SET starts = 10, starts_day = ${today}, used_seconds = included_seconds - ${1800} WHERE id = '${userId}'`
  ])
  assert.deepEqual(
    await codeOf(
      await call(`/v1/boat/sandboxes/${sandbox.id}/resume`, { token, method: 'POST', body: {} })
    ),
    [402, 'out_of_hours']
  )

  // Failed disk refresh must not advance changed_at, so the next cron retries instead of letting Boat expire the disk.
  await editBooks((now) => [
    `UPDATE users SET used_seconds = 0 WHERE id = '${userId}'`,
    `UPDATE computers SET changed_at = ${now - 12 * 24 * HOUR * 1000} WHERE boat_id = '${sandbox.id}'`
  ])
  boat.failNext = 500
  await runCron()
  assert.equal(boat.machines.get(sandbox.id).state, 'archived')
  await runCron()
  assert.equal(boat.machines.get(sandbox.id).state, 'ready')

  // A computer deleted out-of-band on Boat is reaped from the ledger on reconcile.
  boat.machines.delete(sandbox.id)
  await editBooks((now) => [
    `UPDATE computers SET changed_at = ${now - 10 * 60_000} WHERE boat_id = '${sandbox.id}'`
  ])
  await runCron()
  assert.equal((await call(`/v1/boat/sandboxes/${sandbox.id}`, { token })).status, 404)

  // Oversized Stripe webhooks are rejected before HMAC parsing.
  const huge = await call('/v1/billing/webhook', {
    method: 'POST',
    body: 'x'.repeat(300 * 1024),
    headers: { 'stripe-signature': `t=1,v1=${'0'.repeat(64)}` }
  })
  assert.equal(huge.status, 413)
})

test('sign-ups pause when our Boat plan is full', async () => {
  await editBooks((now) =>
    Array.from(
      { length: 20 },
      (_, index) =>
        `INSERT INTO users (id, github_id, handle, plan, period_end, created_at)
         VALUES ('full_${index}', 'full_${index}', 'x', 'cloud', ${now + 1e9}, 0)`
    )
  )
  assert.match(await (await reachPlans(99, 'late')).text(), /Not open to you yet/)
})
