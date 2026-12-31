// Health and admin capacity/quota visibility tests against the real Worker in Miniflare.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { build } from 'esbuild'
import { Miniflare } from 'miniflare'

const BASE = 'https://cloud.test'
const ADMIN_TOKEN = 'ops_admin_token_0123456789abcdef0123456789abcdef'

let script
let mf
let mfUnconfigured

const dispatch = (instance, path, { token, method = 'GET' } = {}) =>
  instance.dispatchFetch(`${BASE}${path}`, {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {}
  })

async function createWorker(bindings) {
  return new Miniflare({
    modules: true,
    script,
    compatibilityDate: '2026-04-01',
    durableObjects: { LEDGER: { className: 'CloudLedger', useSQLite: true } },
    bindings: {
      APP_BASE_URL: BASE,
      BOAT_API_BASE: 'https://boat.dev/api/v1',
      SIZES: 'small,default,large',
      BOAT_STARTS_PER_DAY: '924',
      MAY_SUBSCRIBE: 'alice,bob',
      ...bindings
    }
  })
}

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
  script = bundle.outputFiles[0].text
  mf = await createWorker({ ADMIN_API_TOKEN: ADMIN_TOKEN })
  mfUnconfigured = await createWorker({})
})

after(async () => {
  await mf.dispose()
  await mfUnconfigured.dispose()
})

test('GET /health is unauthenticated and returns minimal liveness payload without internal data', async () => {
  const response = await dispatch(mf, '/health')
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.deepEqual(await response.json(), {
    ok: true,
    service: 'ceruden-cloud-control-plane'
  })

  // Existing app health endpoint stays backwards-compatible.
  const v1 = await dispatch(mf, '/v1/health')
  assert.equal(v1.status, 200)
  assert.deepEqual(await v1.json(), { ok: true, service: 'ceruden-cloud' })
})

test('GET /v1/admin/capacity stays dark (404) until ADMIN_API_TOKEN is configured', async () => {
  const response = await dispatch(mfUnconfigured, '/v1/admin/capacity', { token: ADMIN_TOKEN })
  assert.equal(response.status, 404)
})

test('GET /v1/admin/capacity requires valid ADMIN_API_TOKEN and reports startsToday vs BOAT_STARTS_PER_DAY and active machines', async () => {
  assert.equal((await dispatch(mf, '/v1/admin/capacity')).status, 401)
  assert.equal((await dispatch(mf, '/v1/admin/capacity', { token: 'wrong-token' })).status, 401)

  const namespace = await mf.getDurableObjectNamespace('LEDGER')
  const stub = namespace.get(namespace.idFromName('accounts'))
  const userToken = await stub.signIn('101', 'alice')
  // A normal user bearer session must never unlock admin capacity.
  assert.equal((await dispatch(mf, '/v1/admin/capacity', { token: userToken })).status, 401)

  const initialRes = await dispatch(mf, '/v1/admin/capacity', { token: ADMIN_TOKEN })
  assert.equal(initialRes.status, 200)
  const initial = await initialRes.json()
  assert.equal(initial.ok, true)
  assert.equal(initial.service, 'ceruden-cloud-control-plane')
  assert.equal(initial.startsToday, 0)
  assert.equal(initial.boatStartsPerDay, 924)
  assert.equal(initial.activeMachines, 0)
  assert.equal(initial.paidSeats, 0)
  assert.equal(initial.maxSeats, 77)
  assert.equal(initial.seatsLeft, 77)
  assert.equal(initial.launchGate, 'allowlist')

  // Seed paid users, starts on today's UTC day, and active/sleeping/expired/pending machines.
  const today = initial.utcDay
  const futureMs = (today + 30) * 24 * 3600_000
  const pastMs = (today - 1) * 24 * 3600_000
  await stub.runForTest(
    `UPDATE users SET plan = 'cloud', seats = 1, period_end = ${futureMs}, starts_day = ${today}, starts = 12 WHERE github_id = '101'`
  )
  await stub.runForTest(
    `INSERT INTO users (id, github_id, handle, plan, seats, period_end, starts_day, starts, created_at)
     VALUES ('usr_team', '102', 'bob', 'team', 5, ${futureMs}, ${today}, 34, 0),
            ('usr_old', '103', 'carol', 'cloud', 1, ${futureMs}, ${today - 1}, 19, 0)`
  )
  await stub.runForTest(
    `INSERT INTO computers (user_id, request_key, boat_id, size, is_on, metered_at, stops_at, changed_at)
     VALUES ('usr_team', 'k1', 'sb_1', 'default', 1, 0, ${futureMs}, 0),
            ('usr_team', 'k2', 'sb_2', 'large', 1, 0, ${futureMs}, 0),
            ('usr_team', 'k3', 'sb_3', 'default', 0, 0, ${futureMs}, 0),
            ('usr_team', 'k4', 'sb_4', 'default', 1, 0, ${pastMs}, 0),
            ('usr_team', 'k5', NULL, 'default', 1, 0, ${futureMs}, 0)`
  )

  const populatedRes = await dispatch(mf, '/v1/admin/capacity', { token: ADMIN_TOKEN })
  assert.equal(populatedRes.status, 200)
  const populated = await populatedRes.json()
  assert.deepEqual(populated, {
    ok: true,
    service: 'ceruden-cloud-control-plane',
    utcDay: today,
    startsToday: 46,
    boatStartsPerDay: 924,
    startsUtilizationPct: 5,
    activeMachines: 2,
    keptMachines: 4,
    pendingMachines: 1,
    paidSeats: 7,
    maxSeats: 77,
    seatsLeft: 70,
    seatsUtilizationPct: 9.1,
    launchGate: 'allowlist'
  })
  // Ensure no PII or secrets appear anywhere in the payload.
  const serialized = JSON.stringify(populated)
  assert.equal(serialized.includes('alice'), false)
  assert.equal(serialized.includes('bob'), false)
  assert.equal(serialized.includes('sb_1'), false)
  assert.equal(serialized.includes(ADMIN_TOKEN), false)
})
