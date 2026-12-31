// Calls to Boat, made with our own key.
import type { Env } from './env'
import { errorResponse, readRecord } from './http'

export const OWNER_LABEL = 'ceruden-cloud-user'
export const REQUEST_LABEL = 'ceruden'
const OFF_STATES = new Set(['archived', 'archiving', 'cancelled', 'error'])

/** Any state we don't know counts as on: a computer left running costs more than one stopped twice. */
export function isOffState(state: string): boolean {
  return OFF_STATES.has(state)
}

export function callBoat(
  env: Env,
  path: string,
  method = 'GET',
  body?: unknown,
  headers: Record<string, string> = {}
): Promise<Response> {
  if (!env.BOAT_API_KEY) {
    return Promise.resolve(errorResponse(503, 'not_open', 'Ceruden Cloud isn’t open yet.'))
  }
  const timeoutMs = path.endsWith('/commands') ? 75_000 : 25_000
  return fetch(`${env.BOAT_API_BASE}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${env.BOAT_API_KEY}`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(timeoutMs)
  })
}

export function readList(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.map(readRecord) : []
}
