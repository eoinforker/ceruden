// Boat's HTTP API (docs.boat.dev), limited to what a cloud computer's lifecycle needs.
import { z } from 'zod'
import { getMainHttpClient, type MainHttpClient } from '../network/http-client'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import {
  abortableDelay,
  BoatApiError,
  parseJson,
  retryDelayMs,
  toApiError
} from './boat-api-errors'
import type { CloudComputerSize } from '../../shared/cloud-computer/cloud-computer'

export const BOAT_API_BASE = 'https://boat.dev/api/v1'

const REQUEST_TIMEOUT_MS = 90_000
const UPLOAD_TIMEOUT_MS = 10 * 60_000
const DEFAULT_RETRY_WINDOW_MS = 3 * 60_000

export type BoatFetch = MainHttpClient['fetch']

const boatFetch: BoatFetch = (url, init) =>
  getMainHttpClient().fetch(url, { ...init, credentials: 'omit' })

const SandboxSchema = lazyZodSchema(() =>
  z.object({
    id: z.string().min(1),
    state: z.string(),
    error: z.string().nullish(),
    dataExpiredAt: z.string().nullish(),
    name: z.string().nullish().catch(null),
    type: z.string().nullish().catch(null),
    labels: z.record(z.string(), z.string()).nullish().catch(null),
    archiveAfter: z.string().nullish().catch(null),
    awakeSince: z.string().nullish().catch(null),
    dataExpiresAt: z.string().nullish().catch(null),
    cost: z.object({ dollars: z.number() }).nullish().catch(null),
    stop: z
      .object({ status: z.string().nullish(), error: z.unknown().optional() })
      .nullish()
      .catch(null)
  })
)
export type BoatSandbox = z.infer<typeof SandboxSchema>

const SandboxResponseSchema = lazyZodSchema(() => z.object({ sandbox: SandboxSchema }))
const SandboxListSchema = lazyZodSchema(() =>
  z.object({
    sandboxes: z.array(SandboxSchema),
    pageInfo: z.object({ nextCursor: z.string().nullish() }).nullish().catch(null)
  })
)
const MeSchema = lazyZodSchema(() =>
  z.object({ user: z.object({ id: z.string().nullish() }).nullish().catch(null) })
)
const SshKeySchema = lazyZodSchema(() =>
  z.object({
    machineIp: z.string().nullish(),
    sshUser: z.string().nullish(),
    sshEndpoint: z.string().nullish(),
    hostKey: z.string().min(1)
  })
)
export type BoatSshAccess = z.infer<typeof SshKeySchema>
const UploadUrlSchema = lazyZodSchema(() => z.object({ url: z.string().url() }))
const CommandSchema = lazyZodSchema(() =>
  z.object({
    exitCode: z.number().nullish(),
    stdout: z.string().nullish(),
    stderr: z.string().nullish(),
    timedOut: z.boolean().nullish()
  })
)
export type BoatCommandResult = z.infer<typeof CommandSchema>
const AnythingSchema = lazyZodSchema(() => z.unknown())

type CallOptions = {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'
  body?: unknown
  headers?: Record<string, string>
  signal?: AbortSignal
  timeoutMs?: number
  /** Only calls Boat can safely run twice; others would risk a second paid computer. */
  repeatable?: boolean
  /** A cancel waits for the answer: a dropped create could still start a computer unseen. */
  finishOnCancel?: boolean
}

export type CreateBoatSandboxArgs = {
  size: CloudComputerSize
  ttlSeconds: number | null
  name?: string
  labels: Record<string, string>
  idempotencyKey: string
  signal?: AbortSignal
}

export class BoatApiClient {
  constructor(
    private readonly key: string,
    private readonly options: {
      base?: string
      fetch?: BoatFetch
      retryWindowMs?: number
      service?: string
    } = {}
  ) {}

  /** Whose key this is; throws unless Boat accepts it. */
  async accountId(signal?: AbortSignal): Promise<string | null> {
    const { user } = await this.call('/me', MeSchema, { timeoutMs: 20_000, signal })
    return user?.id ?? null
  }

  async create(args: CreateBoatSandboxArgs): Promise<BoatSandbox> {
    const { sandbox } = await this.call('/sandboxes', SandboxResponseSchema, {
      method: 'POST',
      body: {
        type: args.size,
        ttlSeconds: args.ttlSeconds,
        labels: args.labels,
        ...(args.name ? { name: args.name } : {})
      },
      headers: { 'idempotency-key': args.idempotencyKey },
      signal: args.signal,
      repeatable: true,
      finishOnCancel: true
    })
    return sandbox
  }

  async get(id: string, signal?: AbortSignal): Promise<BoatSandbox> {
    const { sandbox } = await this.call(sandboxPath(id), SandboxResponseSchema, {
      signal,
      repeatable: true
    })
    return sandbox
  }

  async findByLabel(key: string, value: string): Promise<BoatSandbox[]> {
    const query = new URLSearchParams({ label: `${key}=${value}`, limit: '20' })
    const { sandboxes } = await this.call(`/sandboxes?${query.toString()}`, SandboxListSchema, {
      repeatable: true
    })
    return sandboxes
  }

  /** Every computer on the account, with this month's cost. */
  async list(): Promise<BoatSandbox[]> {
    const all: BoatSandbox[] = []
    let cursor: string | null = null
    do {
      const query = new URLSearchParams({
        limit: '200',
        include: 'cost,awakeSince,dataExpiresAt',
        ...(cursor ? { cursor } : {})
      })
      const page: z.infer<typeof SandboxListSchema> = await this.call(
        `/sandboxes?${query.toString()}`,
        SandboxListSchema,
        { timeoutMs: 20_000 }
      )
      all.push(...page.sandboxes)
      cursor = page.pageInfo?.nextCursor ?? null
    } while (cursor)
    return all
  }

  async setTtl(id: string, ttlSeconds: number | null, signal?: AbortSignal): Promise<void> {
    await this.call(sandboxPath(id), AnythingSchema, {
      method: 'PATCH',
      body: { ttlSeconds },
      signal,
      repeatable: true
    })
  }

  /** `exact` freezes programs before saving, so databases come back whole. */
  async stop(id: string, signal?: AbortSignal): Promise<void> {
    await this.call(`${sandboxPath(id)}/stop`, AnythingSchema, {
      method: 'POST',
      body: { exact: true },
      signal,
      repeatable: true
    })
  }

  async resume(id: string, ttlSeconds: number | null, signal?: AbortSignal): Promise<void> {
    await this.call(`${sandboxPath(id)}/resume`, AnythingSchema, {
      method: 'POST',
      body: { ttlSeconds },
      signal,
      repeatable: true
    })
  }

  async delete(id: string, signal?: AbortSignal): Promise<void> {
    await this.call(sandboxPath(id), AnythingSchema, {
      method: 'DELETE',
      headers: { 'x-ascii-confirm-delete': id },
      signal,
      repeatable: true
    })
  }

  addSshKey(id: string, publicKey: string, signal?: AbortSignal): Promise<BoatSshAccess> {
    return this.call(`${sandboxPath(id)}/sshkey`, SshKeySchema, {
      method: 'POST',
      body: { key: publicKey },
      signal,
      repeatable: true
    })
  }

  run(
    id: string,
    args: { command: string; env?: Record<string, string>; timeoutSeconds: number },
    signal?: AbortSignal
  ): Promise<BoatCommandResult> {
    return this.call(`${sandboxPath(id)}/commands`, CommandSchema, {
      method: 'POST',
      body: args,
      signal,
      timeoutMs: (args.timeoutSeconds + 75) * 1000
    })
  }

  async upload(
    id: string,
    path: string,
    bytes: Uint8Array<ArrayBuffer>,
    signal?: AbortSignal
  ): Promise<void> {
    const { url } = await this.call(`${sandboxPath(id)}/files/upload-url`, UploadUrlSchema, {
      method: 'POST',
      body: { path },
      signal,
      repeatable: true
    })
    // The signed URL is its own permission; sending the account key there would leak it to the machine.
    await this.send(
      url,
      {
        method: 'PUT',
        headers: { 'content-type': 'application/octet-stream' },
        body: bytes,
        signal: withTimeout(signal, UPLOAD_TIMEOUT_MS)
      },
      signal
    )
  }

  private failure(status: number | null, code: string | null, text: string): BoatApiError {
    const service = this.options.service ?? 'Boat'
    return new BoatApiError(status, code, `${service} ${text}`, null, service)
  }

  private async call<T>(path: string, schema: z.ZodType<T>, options: CallOptions = {}): Promise<T> {
    const deadline = Date.now() + (this.options.retryWindowMs ?? DEFAULT_RETRY_WINDOW_MS)
    for (let attempt = 0; ; attempt += 1) {
      try {
        const text = await this.send(
          `${this.options.base ?? BOAT_API_BASE}${path}`,
          {
            method: options.method ?? 'GET',
            headers: {
              authorization: `Bearer ${this.key}`,
              ...(options.body === undefined ? {} : { 'content-type': 'application/json' }),
              ...options.headers
            },
            ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
            signal: withTimeout(
              options.finishOnCancel ? undefined : options.signal,
              options.timeoutMs ?? REQUEST_TIMEOUT_MS
            )
          },
          options.signal
        )
        const parsed = schema.safeParse(parseJson(text))
        if (!parsed.success) {
          throw this.failure(200, 'invalid_response', 'sent an answer Ceruden can’t read.')
        }
        return parsed.data
      } catch (error) {
        const delay = retryDelayMs(error, attempt, options.repeatable === true)
        if (delay === null || Date.now() + delay > deadline) {
          throw error
        }
        await abortableDelay(delay, options.signal)
      }
    }
  }

  private async send(url: string, init: RequestInit, signal?: AbortSignal): Promise<string> {
    let response: Response
    let text: string
    try {
      response = await (this.options.fetch ?? boatFetch)(url, init)
      text = await response.text()
    } catch {
      signal?.throwIfAborted()
      throw this.failure(null, null, 'didn’t answer. Check your connection.')
    }
    if (!response.ok) {
      throw toApiError(response, parseJson(text), this.options.service)
    }
    return text
  }
}

function sandboxPath(id: string): string {
  return `/sandboxes/${encodeURIComponent(id)}`
}

function withTimeout(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}
