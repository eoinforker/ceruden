// Health and admin-authenticated capacity/quota visibility for Ceruden Cloud ops.
import { ledgerOf, type Env } from './env'
import { errorResponse, jsonResponse } from './http'
import { maxCustomers } from './plans'

const SERVICE_NAME = 'ceruden-cloud-control-plane'

export function handleHealth(): Response {
  return jsonResponse({ ok: true, service: SERVICE_NAME })
}

export async function handleAdminCapacity(request: Request, env: Env): Promise<Response> {
  const expected = env.ADMIN_API_TOKEN?.trim() ?? ''
  if (!expected) {
    return errorResponse(404, 'not_found', 'Not found.')
  }
  const provided = /^Bearer (\S+)$/.exec(request.headers.get('authorization') ?? '')?.[1] ?? ''
  if (!provided || !(await constantTimeEqual(provided, expected))) {
    return errorResponse(401, 'unauthorized', 'Admin authorization required.')
  }
  const snapshot = await ledgerOf(env).capacitySnapshot()
  const boatStartsPerDay = Number(env.BOAT_STARTS_PER_DAY) || 0
  const maxSeats = maxCustomers(boatStartsPerDay)
  const seatsLeft = Math.max(0, maxSeats - snapshot.paidSeats)
  return jsonResponse({
    ok: true,
    service: SERVICE_NAME,
    utcDay: snapshot.utcDay,
    startsToday: snapshot.startsToday,
    boatStartsPerDay,
    startsUtilizationPct: pct(snapshot.startsToday, boatStartsPerDay),
    activeMachines: snapshot.activeMachines,
    keptMachines: snapshot.keptMachines,
    pendingMachines: snapshot.pendingMachines,
    paidSeats: snapshot.paidSeats,
    maxSeats,
    seatsLeft,
    seatsUtilizationPct: pct(snapshot.paidSeats, maxSeats),
    launchGate: launchGateOf(env.MAY_SUBSCRIBE)
  })
}

function pct(used: number, limit: number): number {
  return limit > 0 ? Math.round((used / limit) * 1000) / 10 : 0
}

function launchGateOf(maySubscribe: string): 'closed' | 'allowlist' | 'open' {
  const entries = maySubscribe
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
  if (entries.length === 0) {
    return 'closed'
  }
  return entries.includes('*') ? 'open' : 'allowlist'
}

async function constantTimeEqual(left: string, right: string): Promise<boolean> {
  const encoder = new TextEncoder()
  const [leftDigest, rightDigest] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(left)),
    crypto.subtle.digest('SHA-256', encoder.encode(right))
  ])
  const a = new Uint8Array(leftDigest)
  const b = new Uint8Array(rightDigest)
  let diff = 0
  for (let i = 0; i < a.length; i++) {
    diff |= a[i] ^ b[i]
  }
  return diff === 0
}
