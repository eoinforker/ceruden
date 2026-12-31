// The daily allowance of a computer without an account, against a real host object.
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { hashCredential } from '../../relay/src/credentials/credential-store'
import { DIRECTOR_VARS, EDGE_URL, stubObjectGlobals } from './director-fixture'

vi.mock('cloudflare:workers', () => ({
  DurableObject: class {
    constructor(
      readonly ctx: unknown,
      readonly env: unknown
    ) {}
  }
}))
const { setup } = await import('./host-control-fixture')

const MIDNIGHT = Date.UTC(2027, 0, 16)
// Close enough that the host's token still holds on the next day.
const EVENING = MIDNIGHT - 30_000
const RESUME_TOKEN = 'R'.repeat(43)

beforeAll(stubObjectGlobals)
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(EVENING)
})
afterEach(() => vi.useRealTimers())

const namespace = (object: unknown) => ({ idFromName: (name: string) => name, get: () => object })

async function seated(accountFree: boolean, service = { countService: async () => false }) {
  const closed: [number, string][] = []
  const splice = {
    isAlive: async () => true,
    closeSplice: async (_id: string, code: number, reason: string) => {
      closed.push([code, reason])
      return 0
    }
  }
  const h = setup({
    accountFree,
    vars: { ...DIRECTOR_VARS, HOST_DAILY_BYTES: '1000', SPLICE_RELAY: namespace(splice), HOST_RELAY: namespace(service) }
  })
  const { userId, relayHostId } = h.claims
  const { assignmentEpoch } = (await h.relay.directorAssign({ userId, relayHostId, cellUrl: EDGE_URL })) as { assignmentEpoch: number }
  const ws = await h.activate(assignmentEpoch, 'relay-limit-v1')
  await h.relay['store'].database.query(
    `INSERT INTO relay_devices (user_id, relay_host_id, relay_device_id, current_hash, current_version, current_expires_at,
       grace_hash, grace_version, grace_expires_at, revoked_at, updated_at) VALUES (?, ?, 'phone-1', ?, 1, ?, NULL, NULL, NULL, NULL, ?)`,
    [userId, relayHostId, hashCredential(RESUME_TOKEN), EVENING + 7 * 86_400_000, EVENING]
  )
  let dials = 0
  const dial = () => h.relay.authorizePhone(`${relayHostId}.0.${String(++dials).padStart(22, 'c')}`, RESUME_TOKEN)
  const notices = () => ws.sent.filter((frame) => frame.type === 'relay-limit')
  return { relay: h.relay, ws, dial, notices, closed }
}

it('closes and refuses phones once the day is used up, keeps the computer connected, and lets them back at midnight UTC', async () => {
  const h = await seated(true)
  expect(await h.dial()).toMatchObject({ ok: true, metered: true })
  await h.relay.spliceUsed(999)
  expect(h.closed).toEqual([])
  await h.relay.spliceUsed(1)
  expect(h.closed).toEqual([[4429, 'daily-limit']])
  expect(h.notices()).toEqual([{ type: 'relay-limit', v: 1, reason: 'daily-limit', resetAt: MIDNIGHT }])
  expect(await h.dial()).toEqual({ ok: false, code: 4429, reason: 'daily-limit' })
  expect(h.ws.closed).toBeNull()
  vi.setSystemTime(MIDNIGHT)
  expect(await h.dial()).toMatchObject({ ok: true, metered: true })
})

it('does not meter an account', async () => {
  const h = await seated(false)
  await h.relay.spliceUsed(1_000_000)
  expect(await h.dial()).toMatchObject({ ok: true })
  expect(await h.dial()).not.toHaveProperty('metered')
  expect(h.notices()).toEqual([])
})

it('closes and refuses phones once the whole service has used up its day', async () => {
  const total = setup({ vars: { SERVICE_DAILY_BYTES: '500' } }).relay
  const h = await seated(true, total as never)
  expect(await h.dial()).toMatchObject({ ok: true })
  await h.relay.spliceUsed(499)
  expect(h.closed).toEqual([])
  await h.relay.spliceUsed(1)
  expect(h.closed).toEqual([[4429, 'daily-limit']])
  expect(await h.dial()).toEqual({ ok: false, code: 4429, reason: 'daily-limit' })
  vi.setSystemTime(MIDNIGHT + 60_000)
  expect(await total.countService(0)).toBe(false)
})

it('warns once at 75% of SERVICE_DAILY_BYTES without disconnecting phones before the hard cap trips', async () => {
  const points: { blobs: string[]; doubles: number[] }[] = []
  const warns: string[] = []
  const errors: string[] = []
  const warnSpy = vi.spyOn(console, 'warn').mockImplementation((msg: unknown) => { warns.push(String(msg)) })
  const errorSpy = vi.spyOn(console, 'error').mockImplementation((msg: unknown) => { errors.push(String(msg)) })
  try {
    const total = setup({
      vars: {
        SERVICE_DAILY_BYTES: '1000',
        METRICS: { writeDataPoint: (p: { blobs: string[]; doubles: number[] }) => points.push(p) }
      }
    }).relay
    const h = await seated(true, total as never)
    expect(await h.dial()).toMatchObject({ ok: true })
    await h.relay.spliceUsed(749)
    expect(points).toEqual([])
    expect(warns).toEqual([])
    expect(h.closed).toEqual([])

    await h.relay.spliceUsed(1)
    expect(h.closed).toEqual([])
    expect(points).toHaveLength(1)
    expect(points[0]).toMatchObject({ blobs: ['service_usage_warn', '75pct', 'dev', '', ''], doubles: [750, 1000, 75] })
    expect(warns).toHaveLength(1)
    expect(JSON.parse(warns[0])).toMatchObject({
      event: 'service_daily_capacity_warning',
      bytes: 750,
      limit: 1000,
      utilizationPct: 75
    })

    await h.relay.spliceUsed(100)
    expect(points).toHaveLength(1)
    expect(warns).toHaveLength(1)
    expect(h.closed).toEqual([])

    await h.relay.spliceUsed(150)
    expect(h.closed).toEqual([[4429, 'daily-limit']])
    expect(errors).toHaveLength(1)
    expect(JSON.parse(errors[0])).toMatchObject({
      event: 'service_daily_capacity_reached',
      bytes: 1000,
      limit: 1000
    })
  } finally {
    warnSpy.mockRestore()
    errorSpy.mockRestore()
  }
})

it('closes orphaned splices when they exceed the daily limit while control is reconnecting', async () => {
  const h = await seated(true)
  const connId = `${h.relay['activeControl']()!.a.claims.relayHostId}.0.${'1'.padStart(22, 'c')}`
  const auth = await h.relay.authorizePhone(connId, RESUME_TOKEN)
  expect(auth).toMatchObject({ ok: true, metered: true })
  if (!auth.ok) { return }
  expect(await h.relay.confirmSplice(connId, auth.generation)).toMatchObject({ ok: true })
  await h.relay.webSocketClose(h.ws as never, 1006, '')
  expect(h.closed).toEqual([])
  await h.relay.spliceUsed(1000)
  expect(h.closed).toEqual([[4429, 'daily-limit']])
})
