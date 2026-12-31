// Vitest coverage for production relay alerts: probe-only mode, webhook auto-dispatch,
// health/latency probes, and service daily capacity early-warning rules.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { evaluate } from '../src/alerts'
import { HEALTH_PROBE_SLOW_MS, probeHealth } from '../src/alerts-probe'
import { RULES, SQL, thresholds, type RelayAlertsEnv } from '../src/alerts-rules'
import { isServiceUsageWarning, serviceUsageTransition } from '../src/host-usage'

const FIXED_TIME = Date.UTC(2026, 11, 30, 10, 17)
const TIB = 1024 ** 4
const originalFetch = globalThis.fetch

afterEach(() => {
  globalThis.fetch = originalFetch
  vi.restoreAllMocks()
})

const healthyFetch = (overrides: Record<string, Response | (() => Response)> = {}) =>
  vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
    const override = overrides[url]
    if (override) { return typeof override === 'function' ? override() : override.clone() }
    if (url.endsWith('/health') || url.endsWith('/__health/object')) {
      return Response.json({ ok: true }, { status: 200 })
    }
    if (url.endsWith('/v1/host/control')) {
      return new Response(null, { status: 401 })
    }
    return new Response(`unexpected ${init?.method ?? 'GET'} ${url}`, { status: 500 })
  }) as unknown as typeof fetch

describe('service daily capacity warning', () => {
  it('computes 75% warning and 100% hard-cap transitions cleanly', () => {
    expect(isServiceUsageWarning(Math.floor(TIB * 0.74), TIB)).toBe(false)
    expect(isServiceUsageWarning(Math.ceil(TIB * 0.75), TIB)).toBe(true)
    expect(isServiceUsageWarning(TIB, 0)).toBe(false)

    expect(serviceUsageTransition(740, 750, 1000)).toEqual({
      crossedWarn: true,
      crossedLimit: false,
      utilizationPct: 75
    })
    expect(serviceUsageTransition(750, 900, 1000)).toEqual({
      crossedWarn: false,
      crossedLimit: false,
      utilizationPct: 90
    })
    expect(serviceUsageTransition(950, 1000, 1000)).toEqual({
      crossedWarn: false,
      crossedLimit: true,
      utilizationPct: 100
    })
  })

  it('breaches service-daily-capacity at >= 75% of SERVICE_DAILY_BYTES or on warn/limit events', () => {
    const rule = RULES.find((r) => r.id === 'service-daily-capacity')
    expect(rule).toBeDefined()
    const t = thresholds({ ENVIRONMENT: 'production' })
    expect(t.serviceDailyBytes).toBe(TIB)
    expect(t.serviceCapacityWarnPct).toBe(75)

    expect(rule!.breach({ service_daily_bytes: Math.floor(TIB * 0.74), service_usage_warn: 0, service_daily_limit: 0 }, t)).toBe(false)
    expect(rule!.breach({ service_daily_bytes: Math.ceil(TIB * 0.75), service_usage_warn: 0, service_daily_limit: 0 }, t)).toBe(true)
    expect(rule!.breach({ service_daily_bytes: 0, service_usage_warn: 1, service_daily_limit: 0 }, t)).toBe(true)
    expect(rule!.breach({ service_daily_bytes: 0, service_usage_warn: 0, service_daily_limit: 1 }, t)).toBe(true)
    expect(rule!.describe({ service_daily_bytes: Math.ceil(TIB * 0.8), service_usage_warn: 1, service_daily_limit: 0 }, t)).toContain('80.0% of 1024.0 GiB')

    const sql = SQL('ceruden_relay', 17, 2)
    expect(sql).toContain("blob1 = 'service_usage_warn'")
    expect(sql).toContain("blob1 = 'daily_limit' AND blob2 = 'service'")
  })
})

describe('probe-only alert mode', () => {
  const probeEnv: RelayAlertsEnv = {
    ENVIRONMENT: 'production',
    DIRECTOR_PROBE_URL: 'https://relay-director.ceruden.com',
    EDGE_PROBE_URL: 'https://relay.ceruden.com'
  }

  it('runs director and edge probes without AE_READ_TOKEN or ALERT_WEBHOOK_URL and logs structured run summary', async () => {
    const logs: string[] = []
    vi.spyOn(console, 'log').mockImplementation((msg: unknown) => { logs.push(String(msg)) })
    const mocked = healthyFetch()
    globalThis.fetch = mocked

    const fired = await evaluate(probeEnv, FIXED_TIME)
    expect(fired).toEqual([])
    expect(mocked).toHaveBeenCalledTimes(4)
    expect(logs).toHaveLength(1)
    expect(JSON.parse(logs[0])).toEqual({
      event: 'relay_alerts_run',
      environment: 'production',
      mode: 'probe-only',
      ok: true,
      alerts: 0,
      webhookConfigured: false
    })
  })

  it('logs structured alerts in probe-only mode when probes fail even without ALERT_WEBHOOK_URL', async () => {
    const errors: string[] = []
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation((msg: unknown) => { errors.push(String(msg)) })
    globalThis.fetch = healthyFetch({
      'https://relay-director.ceruden.com/health': Response.json({ ok: false }, { status: 503 }),
      'https://relay.ceruden.com/v1/host/control': new Response(null, { status: 500 })
    })

    const fired = await evaluate(probeEnv, FIXED_TIME)
    expect(fired).toHaveLength(2)
    expect(fired.some((a) => a.startsWith('FIRING director-health:'))).toBe(true)
    expect(fired.some((a) => a.startsWith('FIRING edge-probe:'))).toBe(true)
    expect(errors).toHaveLength(2)
    expect(JSON.parse(errors[0])).toMatchObject({
      event: 'relay_alert',
      environment: 'production',
      mode: 'probe-only',
      webhookConfigured: false
    })
  })

  it('automatically dispatches webhook alerts once ALERT_WEBHOOK_URL is configured in probe-only mode', async () => {
    const webhookPosts: string[] = []
    vi.spyOn(console, 'log').mockImplementation(() => {})
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const webhookUrl = 'https://hooks.example.test/ceruden-alerts'
    globalThis.fetch = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url
      if (url === webhookUrl) {
        webhookPosts.push(String((JSON.parse(String(init?.body)) as { text?: string }).text))
        return new Response('ok', { status: 200 })
      }
      if (url === 'https://relay.ceruden.com/__health/object') {
        return Response.json({ ok: false }, { status: 503 })
      }
      if (url.endsWith('/health')) { return Response.json({ ok: true }, { status: 200 }) }
      if (url.endsWith('/v1/host/control')) { return new Response(null, { status: 401 }) }
      return new Response('unexpected', { status: 500 })
    }) as unknown as typeof fetch

    const fired = await evaluate({ ...probeEnv, ALERT_WEBHOOK_URL: webhookUrl }, FIXED_TIME)
    expect(fired).toEqual(['FIRING object-probe: object health check got 503, expected 200'])
    expect(webhookPosts).toEqual(['[relay-edge production] FIRING object-probe: object health check got 503, expected 200'])
  })

  it('alerts when /health exceeds latency budget', async () => {
    globalThis.fetch = healthyFetch()
    let ticks = 0
    const clock = () => (ticks++ === 0 ? 1_000 : 1_000 + HEALTH_PROBE_SLOW_MS + 50)
    const err = await probeHealth('https://relay-director.ceruden.com', 'director health', clock)
    expect(err).toBe(`director health took ${HEALTH_PROBE_SLOW_MS + 50} ms`)
  })
})
