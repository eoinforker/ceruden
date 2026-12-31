import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'

const MAX_RETRY_DELAY_MS = 15_000
const MAX_START_LIMIT_WAIT_MS = 60_000

const ErrorBodySchema = lazyZodSchema(() =>
  z.object({
    code: z.string().nullish(),
    message: z.string().nullish(),
    error: z
      .object({
        code: z.string().nullish(),
        message: z.string().nullish(),
        details: z
          .object({ retryable: z.boolean().nullish(), retryAfter: z.number().nullish() })
          .nullish()
          .catch(null)
      })
      .nullish()
      .catch(null),
    retryAfterSeconds: z.number().nullish().catch(null)
  })
)

export class BoatApiError extends Error {
  constructor(
    /** null when Boat never answered. */
    readonly status: number | null,
    readonly code: string | null,
    message: string,
    readonly retryAfterMs: number | null = null,
    /** Who answered: Ceruden Cloud speaks Boat's API, but its own words suit its customers better. */
    readonly service: string = 'Boat'
  ) {
    super(message)
    this.name = 'BoatApiError'
  }
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function toApiError(response: Response, json: unknown, service = 'Boat'): BoatApiError {
  const parsed = ErrorBodySchema.safeParse(json)
  const body = parsed.success ? parsed.data : null
  const code = body?.code ?? body?.error?.code ?? null
  const seconds =
    body?.retryAfterSeconds ??
    body?.error?.details?.retryAfter ??
    Number(response.headers.get('retry-after'))
  const retryAfterMs = Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : null
  return new BoatApiError(
    response.status,
    code,
    body?.message ?? body?.error?.message ?? `${service} answered with status ${response.status}.`,
    retryAfterMs,
    service
  )
}

// These say the call did not run yet, so sending it again is safe whatever it does.
const NOT_READY_CODES = new Set([
  'sandbox_restoring',
  'sandbox_starting',
  'sandbox_securing',
  'sandbox_resuming',
  'sandbox_stopping',
  'idempotency_in_progress'
])

// Plan limits: asking again gets the same answer until the user changes something.
const PLAN_LIMIT_CODES = new Set([
  'limit_reached',
  'member_limit_reached',
  'trial_compute_limit_reached'
])

export function retryDelayMs(error: unknown, attempt: number, repeatable: boolean): number | null {
  if (!(error instanceof BoatApiError)) {
    return null
  }
  if (error.code !== null && PLAN_LIMIT_CODES.has(error.code)) {
    return null
  }
  if (error.code === 'rate_limited') {
    const wait = error.retryAfterMs
    return repeatable && attempt === 0 && wait !== null && wait <= MAX_START_LIMIT_WAIT_MS
      ? wait
      : null
  }
  const notReady = error.code !== null && NOT_READY_CODES.has(error.code)
  const transient =
    repeatable &&
    attempt < 5 &&
    (error.status === null || error.status >= 500 || error.status === 429)
  if (!notReady && !transient) {
    return null
  }
  return Math.min(error.retryAfterMs ?? 1000 * 2 ** Math.min(attempt, 3), MAX_RETRY_DELAY_MS)
}

export function abortableDelay(ms: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted()
  return new Promise((resolve, reject) => {
    const abort = (): void => {
      clearTimeout(timer)
      reject(signal?.reason)
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', abort, { once: true })
  })
}
