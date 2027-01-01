// Cloudflare Sandbox Worker HTTP API client (talks to cloud/apps/sandbox-worker).
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import type { CloudComputerSize } from '../../shared/cloud-computer/cloud-computer'
import { getMainHttpClient, type MainHttpClient } from '../network/http-client'
import { BoatApiError, parseJson } from './boat-api-errors'
import type {
  CloudComputerCommandResult,
  CloudComputerExecClient
} from './cloud-computer-exec-client'

export const DEFAULT_CLOUDFLARE_SANDBOX_URL = 'https://sandbox.ceruden.com'

export type CloudflareSandboxFetch = MainHttpClient['fetch']

const defaultFetch: CloudflareSandboxFetch = (url, init) =>
  getMainHttpClient().fetch(url, { ...init, credentials: 'omit' })

const HealthSchema = lazyZodSchema(() =>
  z.object({
    ok: z.boolean().default(true),
    accountId: z.string().nullish().catch(null)
  })
)

const SandboxSchema = lazyZodSchema(() =>
  z.object({
    id: z.string().min(1),
    name: z.string().nullish().catch(null),
    state: z.string().default('on'),
    size: z.string().nullish().catch(null),
    labels: z.record(z.string(), z.string()).nullish().catch(null),
    awakeSince: z.number().nullish().catch(null),
    sleepsAt: z.number().nullish().catch(null),
    monthDollars: z.number().nullish().catch(null),
    previewUrl: z.string().url().nullish().catch(null)
  })
)
export type CloudflareSandboxRecord = z.infer<typeof SandboxSchema>

const SandboxListSchema = lazyZodSchema(() =>
  z.union([
    z.array(SandboxSchema),
    z.object({ sandboxes: z.array(SandboxSchema) }).transform((v) => v.sandboxes)
  ])
)

const ExecSchema = lazyZodSchema(() =>
  z.object({
    stdout: z.string().nullish(),
    stderr: z.string().nullish(),
    exitCode: z.number().nullish(),
    timedOut: z.boolean().nullish()
  })
)

const ConnectSchema = lazyZodSchema(() =>
  z.object({
    pairingCode: z.string().min(1),
    projectRoot: z.string().min(1).optional()
  })
)

export type CloudflareSandboxCredential = {
  baseUrl: string
  token: string
}

/**
 * Accepts:
 * - `https://worker.example.com|<bearer-token>`
 * - JSON `{ "url": "https://...", "token": "..." }`
 * - `<bearer-token>` alone (uses fallbackUrl)
 */
export function parseCloudflareSandboxCredential(
  raw: string,
  fallbackUrl: string = DEFAULT_CLOUDFLARE_SANDBOX_URL
): CloudflareSandboxCredential | null {
  const trimmed = raw.trim()
  if (!trimmed) {
    return null
  }
  if (trimmed.startsWith('{')) {
    const parsed = parseJson(trimmed)
    if (
      parsed &&
      typeof parsed === 'object' &&
      'url' in parsed &&
      'token' in parsed &&
      typeof parsed.url === 'string' &&
      typeof parsed.token === 'string'
    ) {
      const baseUrl = normalizeBaseUrl(parsed.url)
      const token = parsed.token.trim()
      return baseUrl && token ? { baseUrl, token } : null
    }
    return null
  }
  const pipeIndex = trimmed.indexOf('|')
  if (pipeIndex > 0) {
    const baseUrl = normalizeBaseUrl(trimmed.slice(0, pipeIndex))
    const token = trimmed.slice(pipeIndex + 1).trim()
    return baseUrl && token ? { baseUrl, token } : null
  }
  const baseUrl = normalizeBaseUrl(fallbackUrl)
  return baseUrl ? { baseUrl, token: trimmed } : null
}

function normalizeBaseUrl(candidate: string): string | null {
  try {
    const parsed = new URL(candidate.trim())
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null
    }
    return parsed.toString().replace(/\/+$/, '')
  } catch {
    return null
  }
}

export class CloudflareSandboxApiClient implements CloudComputerExecClient {
  private readonly baseUrl: string
  private readonly token: string
  private readonly fetcher: CloudflareSandboxFetch

  constructor(
    credential: CloudflareSandboxCredential,
    options: { fetch?: CloudflareSandboxFetch } = {}
  ) {
    this.baseUrl = credential.baseUrl.replace(/\/+$/, '')
    this.token = credential.token
    this.fetcher = options.fetch ?? defaultFetch
  }

  async accountId(signal?: AbortSignal): Promise<string | null> {
    const health = await this.request('/v1/health', HealthSchema, { signal })
    return health.accountId ?? this.baseUrl
  }

  async list(signal?: AbortSignal): Promise<CloudflareSandboxRecord[]> {
    return this.request('/v1/sandboxes', SandboxListSchema, { signal })
  }

  async create(args: {
    id: string
    name: string
    size: CloudComputerSize
    labels: Record<string, string>
    sleepAfterSeconds: number | null
    signal?: AbortSignal
  }): Promise<CloudflareSandboxRecord> {
    return this.request('/v1/sandboxes', SandboxSchema, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        id: args.id,
        name: args.name,
        size: args.size,
        labels: args.labels,
        sleepAfterSeconds: args.sleepAfterSeconds
      }),
      signal: args.signal
    })
  }

  async sleep(id: string, signal?: AbortSignal): Promise<void> {
    await this.requestRaw(`/v1/sandboxes/${encodeURIComponent(id)}/sleep`, {
      method: 'POST',
      signal
    })
  }

  async wake(id: string, signal?: AbortSignal): Promise<void> {
    await this.requestRaw(`/v1/sandboxes/${encodeURIComponent(id)}/wake`, {
      method: 'POST',
      signal
    })
  }

  async remove(id: string, signal?: AbortSignal): Promise<boolean> {
    try {
      await this.requestRaw(`/v1/sandboxes/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        signal
      })
      return true
    } catch (error) {
      if (error instanceof BoatApiError && error.status === 404) {
        return false
      }
      throw error
    }
  }

  async upload(
    id: string,
    remotePath: string,
    bytes: Uint8Array,
    signal?: AbortSignal
  ): Promise<void> {
    const query = new URLSearchParams({ path: remotePath })
    await this.requestRaw(
      `/v1/sandboxes/${encodeURIComponent(id)}/files?${query.toString()}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/octet-stream' },
        body: Buffer.from(bytes),
        signal
      },
      10 * 60_000
    )
  }

  async run(
    id: string,
    args: { command: string; env?: Record<string, string>; timeoutSeconds?: number },
    signal?: AbortSignal
  ): Promise<CloudComputerCommandResult> {
    const timeoutSeconds = Math.min(600, Math.max(10, args.timeoutSeconds ?? 300))
    return this.request(
      `/v1/sandboxes/${encodeURIComponent(id)}/exec`,
      ExecSchema,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          command: args.command,
          ...(args.env ? { env: args.env } : {}),
          timeoutSeconds
        }),
        signal
      },
      (timeoutSeconds + 75) * 1000
    )
  }

  async connect(
    id: string,
    projectRoot: string,
    signal?: AbortSignal
  ): Promise<{ pairingCode: string; projectRoot: string }> {
    const reply = await this.request(
      `/v1/sandboxes/${encodeURIComponent(id)}/connect`,
      ConnectSchema,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ projectRoot }),
        signal
      }
    )
    return { pairingCode: reply.pairingCode, projectRoot: reply.projectRoot ?? projectRoot }
  }

  private async request<T>(
    path: string,
    schema: z.ZodType<T>,
    init: RequestInit = {},
    timeoutMs?: number
  ): Promise<T> {
    const raw = await this.requestRaw(path, init, timeoutMs)
    const parsed = schema.safeParse(raw)
    if (!parsed.success) {
      throw new BoatApiError(
        200,
        'invalid_response',
        'Cloudflare Sandbox sent an answer Ceruden can’t read.',
        null,
        'Cloudflare'
      )
    }
    return parsed.data
  }

  private async requestRaw(
    path: string,
    init: RequestInit = {},
    timeoutMs = 60_000
  ): Promise<unknown> {
    const timeout = AbortSignal.timeout(timeoutMs)
    const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout
    let response: Response
    try {
      response = await this.fetcher(`${this.baseUrl}${path}`, {
        ...init,
        signal,
        headers: {
          Authorization: `Bearer ${this.token}`,
          ...init.headers
        }
      })
    } catch (error) {
      if (init.signal?.aborted) {
        throw error
      }
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new BoatApiError(null, 'timeout', 'Cloudflare Sandbox timed out.', null, 'Cloudflare')
      }
      throw new BoatApiError(
        null,
        'network_error',
        error instanceof Error ? error.message : 'Network error',
        null,
        'Cloudflare'
      )
    }
    if (response.status === 204) {
      return null
    }
    const text = (await response.text()).trim()
    const body = text ? parseJson(text) : null
    if (!response.ok) {
      const msg =
        body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
          ? body.error
          : `Cloudflare Sandbox returned HTTP ${response.status}`
      throw new BoatApiError(response.status, null, msg, null, 'Cloudflare')
    }
    return body
  }
}
