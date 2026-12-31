// Synthetic liveness probe for the alerts Worker: an unauthenticated control upgrade must be
// refused 401 by the edge's router, which proves the Worker is up, routing and verifying tokens
// without touching any object or database. Stateless, like the rules: one failed run alerts (with
// the status), and every later failing run alerts again until the edge answers.
// probeObject goes one step deeper: GET /__health/object makes the edge call a canary HostRelay
// object that reads its own storage, so a broken object runtime (or storage) alerts too.

export const PROBE_TIMEOUT_MS = 5_000

// null when the edge answered 401 in time; otherwise what went wrong.
export function probeEdge(baseUrl: string, now: () => number = Date.now): Promise<string | null> {
  return probeUnauthenticatedUpgrade(`${baseUrl.replace(/\/+$/, '')}/v1/host/control`, 'control', now)
}

// Shared with the connector wake alerts (its own upgrade path); `what` names the upgrade in messages.
export async function probeUnauthenticatedUpgrade(url: string, what: string, now: () => number = Date.now): Promise<string | null> {
  const started = now()
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(new DOMException('probe timed out', 'TimeoutError')), PROBE_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      headers: {
        upgrade: 'websocket',
        connection: 'Upgrade',
        'sec-websocket-version': '13',
        'sec-websocket-key': btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
      },
      signal: abort.signal
    })
    const elapsed = now() - started
    // Never keep a socket the edge unexpectedly accepted.
    const socket = (response as Response & { webSocket?: WebSocket | null }).webSocket
    if (socket) {
      socket.accept()
      socket.close(1000, 'probe')
    }
    if (response.status !== 401) { return `unauthenticated ${what} upgrade got ${response.status}, expected 401` }
    if (elapsed > PROBE_TIMEOUT_MS) { return `unauthenticated ${what} upgrade took ${elapsed} ms` }
    return null
  } catch (error) {
    const name = (error as Error).name
    return name === 'TimeoutError' || name === 'AbortError'
      ? `unauthenticated ${what} upgrade timed out after ${PROBE_TIMEOUT_MS} ms`
      : `unauthenticated ${what} upgrade failed: ${(error as Error).message}`
  } finally {
    clearTimeout(timer)
  }
}

// Slower than this (or not {ok:true} with 200) alerts as 'object-probe'.
export const OBJECT_PROBE_SLOW_MS = 2_000
// Slower than this (or not {ok:true} with 200) alerts on /health.
export const HEALTH_PROBE_SLOW_MS = 2_000

async function probeJsonHealth(
  url: string,
  what: string,
  slowMs: number,
  now: () => number
): Promise<string | null> {
  const started = now()
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(new DOMException('probe timed out', 'TimeoutError')), PROBE_TIMEOUT_MS)
  try {
    const response = await fetch(url, { signal: abort.signal })
    const body = (await response.json().catch(() => null)) as { ok?: unknown } | null
    const elapsed = now() - started
    if (response.status !== 200 || body?.ok !== true) { return `${what} got ${response.status}, expected 200` }
    if (elapsed > slowMs) { return `${what} took ${elapsed} ms` }
    return null
  } catch (error) {
    const name = (error as Error).name
    return name === 'TimeoutError' || name === 'AbortError'
      ? `${what} timed out after ${PROBE_TIMEOUT_MS} ms`
      : `${what} failed: ${(error as Error).message}`
  } finally {
    clearTimeout(timer)
  }
}

// null when GET /health answered 200 {ok:true} within HEALTH_PROBE_SLOW_MS.
export function probeHealth(baseUrl: string, what = 'health check', now: () => number = Date.now): Promise<string | null> {
  return probeJsonHealth(`${baseUrl.replace(/\/+$/, '')}/health`, what, HEALTH_PROBE_SLOW_MS, now)
}

// null when the canary object answered 200 {ok:true} within OBJECT_PROBE_SLOW_MS.
export function probeObject(baseUrl: string, now: () => number = Date.now): Promise<string | null> {
  return probeJsonHealth(`${baseUrl.replace(/\/+$/, '')}/__health/object`, 'object health check', OBJECT_PROBE_SLOW_MS, now)
}
