// Edge alerts: a separate cron Worker (wrangler.alerts.ceruden.jsonc / wrangler.alerts.jsonc) so
// it keeps running when the edge itself is broken or mid-deploy. Every 5 min it runs synthetic
// probes (director /health, edge /health, unauthenticated control upgrade 401, and canary DO
// /__health/object) and, when Analytics Engine credentials are configured, reads the edge's
// dataset over the SQL API. Stateless: "starts breaching" = breaching in the last window but not
// in the one before (plus hourly reminders while persisting).
// Secrets (set from stdin, never in config or logs): ALERT_WEBHOOK_URL (Slack-compatible incoming
// webhook: POST {text}), AE_READ_TOKEN (Account Analytics: Read), optionally CF_GRAPHQL_TOKEN.
// Without AE_READ_TOKEN / ALERT_WEBHOOK_URL, probe-only mode still runs every 5 min and logs
// structured JSON alerts to Workers Observability; setting ALERT_WEBHOOK_URL activates webhooks.
import { probeEdge, probeHealth, probeObject } from './alerts-probe'
import { cloudflareErrors } from './alerts-cloudflare'
import { DB_P95_SQL, RULES, SQL, WINDOW_MIN, thresholds, type AlertsEnv, type Counts, type RelayAlertsEnv } from './alerts-rules'

export { ADMIN_SUCCESS_LABELS, RULES, type AlertsEnv, type RelayAlertsEnv } from './alerts-rules'

// Analytics Engine ingestion is not instant.
const LAG_MIN = 2

type AlertMode = 'probe-only' | 'full'

async function window(env: AlertsEnv, fromMin: number, toMin: number): Promise<Counts> {
  const [counts, latency] = await Promise.all([
    query(env, SQL(env.DATASET, fromMin, toMin)),
    query(env, DB_P95_SQL(env.DATASET, fromMin, toMin))
  ])
  return { ...counts, ...latency }
}

async function query(env: AlertsEnv, sql: string): Promise<Counts> {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.ACCOUNT_ID}/analytics_engine/sql`, {
    method: 'POST',
    headers: { authorization: `Bearer ${env.AE_READ_TOKEN}` },
    body: sql
  })
  if (!response.ok) { throw new Error(`analytics query failed: ${response.status}`) }
  const row = ((await response.json()) as { data: Record<string, unknown>[] }).data[0] ?? {}
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k, Number(v) || 0]))
}

async function deliver(env: RelayAlertsEnv, text: string, mode: AlertMode): Promise<void> {
  const webhookConfigured = Boolean(env.ALERT_WEBHOOK_URL)
  console.error(JSON.stringify({ event: 'relay_alert', environment: env.ENVIRONMENT, mode, alert: text, webhookConfigured }))
  if (!env.ALERT_WEBHOOK_URL) { return }
  try {
    const response = await fetch(env.ALERT_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text: `[relay-edge ${env.ENVIRONMENT}] ${text}` })
    })
    if (!response.ok) {
      console.error(JSON.stringify({ event: 'relay_alert_webhook_failed', environment: env.ENVIRONMENT, status: response.status }))
    }
  } catch (error) {
    console.error(JSON.stringify({ event: 'relay_alert_webhook_failed', environment: env.ENVIRONMENT, error: (error as Error).message }))
  }
}

async function probes(env: RelayAlertsEnv): Promise<string[]> {
  const tasks: Promise<string | null>[] = []
  if (env.DIRECTOR_PROBE_URL) {
    tasks.push(probeHealth(env.DIRECTOR_PROBE_URL, 'director health').then((err) => (err ? `FIRING director-health: ${err}` : null)))
  }
  if (env.EDGE_PROBE_URL) {
    tasks.push(
      probeHealth(env.EDGE_PROBE_URL, 'edge health').then((err) => (err ? `FIRING edge-health: ${err}` : null)),
      probeEdge(env.EDGE_PROBE_URL).then((err) => (err ? `FIRING edge-probe: ${err}` : null)),
      probeObject(env.EDGE_PROBE_URL).then((err) => (err ? `FIRING object-probe: ${err}` : null))
    )
  }
  if (tasks.length === 0) { return [] }
  return (await Promise.all(tasks)).filter((alert): alert is string => alert !== null)
}

// Cloudflare's counts merged into each window; an unreadable API skips the rule and says so hourly.
async function withCloudflare(env: AlertsEnv, now: Counts, before: Counts, hourly: boolean): Promise<string | null> {
  try {
    const counts = await cloudflareErrors(env, WINDOW_MIN, LAG_MIN)
    if (counts) {
      Object.assign(now, counts[0])
      Object.assign(before, counts[1])
    }
    return null
  } catch (error) {
    return hourly ? `alerts cannot read Cloudflare analytics: ${(error as Error).message}` : null
  }
}

function logRun(env: RelayAlertsEnv, mode: AlertMode, alerts: number): void {
  console.log(
    JSON.stringify({
      event: 'relay_alerts_run',
      environment: env.ENVIRONMENT,
      mode,
      ok: alerts === 0,
      alerts,
      webhookConfigured: Boolean(env.ALERT_WEBHOOK_URL)
    })
  )
}

export async function evaluate(env: RelayAlertsEnv, scheduledTime: number): Promise<string[]> {
  const hasProbes = Boolean(env.EDGE_PROBE_URL || env.DIRECTOR_PROBE_URL)
  const hasAnalytics = Boolean(env.AE_READ_TOKEN && env.ACCOUNT_ID && env.DATASET)
  if (!hasProbes && !hasAnalytics) {
    console.warn(JSON.stringify({ event: 'relay_alerts_skipped', environment: env.ENVIRONMENT, reason: 'no_probes_or_analytics_configured' }))
    return []
  }
  const mode: AlertMode = hasAnalytics ? 'full' : 'probe-only'
  const limits = thresholds(env)
  const probeAlerts = await probes(env)
  for (const text of probeAlerts) { await deliver(env, text, mode) }
  if (!hasAnalytics) {
    logRun(env, mode, probeAlerts.length)
    return probeAlerts
  }
  const fullEnv: AlertsEnv = {
    ...env,
    ACCOUNT_ID: env.ACCOUNT_ID!,
    DATASET: env.DATASET!,
    AE_READ_TOKEN: env.AE_READ_TOKEN!,
    ALERT_WEBHOOK_URL: env.ALERT_WEBHOOK_URL ?? ''
  }
  let now: Counts
  let before: Counts
  try {
    ;[now, before] = await Promise.all([
      window(fullEnv, WINDOW_MIN + LAG_MIN, LAG_MIN),
      window(fullEnv, 2 * WINDOW_MIN + LAG_MIN, WINDOW_MIN + LAG_MIN)
    ])
  } catch (error) {
    const text = `alerts cannot read metrics: ${(error as Error).message}`
    await deliver(env, text, mode)
    const all = [...probeAlerts, text]
    logRun(env, mode, all.length)
    return all
  }
  const hourly = new Date(scheduledTime).getUTCMinutes() < 5
  const unreadable = await withCloudflare(fullEnv, now, before, hourly)
  const fired: string[] = unreadable ? [unreadable] : []
  for (const rule of RULES) {
    if (!rule.breach(now, limits, before)) { continue }
    const started = !rule.breach(before, limits)
    if (started || hourly) { fired.push(`${started ? 'FIRING' : 'STILL FIRING'} ${rule.id}: ${rule.describe(now, limits)}`) }
  }
  for (const text of fired) { await deliver(env, text, mode) }
  const all = [...probeAlerts, ...fired]
  logRun(env, mode, all.length)
  return all
}

export default {
  async scheduled(controller: ScheduledController, env: RelayAlertsEnv): Promise<void> {
    await evaluate(env, controller.scheduledTime)
  }
} satisfies ExportedHandler<RelayAlertsEnv>
