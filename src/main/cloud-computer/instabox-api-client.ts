// InstaBox HTTP API client (https://instabox.sh/docs/api-reference).
import type { z } from 'zod'
import { getMainHttpClient, type MainHttpClient } from '../network/http-client'
import { abortableDelay, BoatApiError, parseJson } from './boat-api-errors'
import type {
  CloudComputerCommandResult,
  CloudComputerExecClient
} from './cloud-computer-exec-client'
import {
  extractInstaboxError,
  InstaboxExecSchema,
  instaboxError,
  InstaboxLateErrorSchema,
  InstaboxMachineListSchema,
  InstaboxMachineSchema,
  InstaboxMeSchema,
  InstaboxOperationSchema,
  InstaboxSshTokenSchema,
  isInstaboxOperationConflict,
  parseInstaboxResponse,
  parseInstaboxSshAccess,
  toInstaboxNetworkError,
  type InstaboxMachine,
  type InstaboxSshAccess
} from './instabox-api-schemas'

export { parseInstaboxSshAccess, type InstaboxMachine, type InstaboxSshAccess }

export const INSTABOX_API_BASE = 'https://api.instabox.sh/v1'
const OP_TIMEOUT_MS = 10 * 60_000
const DELETE_WAIT_MS = 2 * 60_000

export type InstaboxFetch = MainHttpClient['fetch']
const defaultFetch: InstaboxFetch = (url, init) =>
  getMainHttpClient().fetch(url, { ...init, credentials: 'omit' })

export type CreateInstaboxMachineArgs = {
  name: string
  vcpus?: number
  memMiB?: number
  labels: Record<string, string>
  idempotencyKey: string
  signal?: AbortSignal
}

export class InstaboxApiClient implements CloudComputerExecClient {
  private readonly base: string
  private readonly fetcher: InstaboxFetch
  private readonly pollMs: number

  constructor(
    private readonly key: string,
    options: { base?: string; fetch?: InstaboxFetch; pollMs?: number } = {}
  ) {
    this.base = (options.base ?? INSTABOX_API_BASE).replace(/\/+$/, '')
    this.fetcher = options.fetch ?? defaultFetch
    this.pollMs = options.pollMs ?? 1500
  }

  async accountId(signal?: AbortSignal): Promise<string | null> {
    const me = await this.request('/me', InstaboxMeSchema, { signal })
    return me.org?.id ?? me.user?.id ?? me.id ?? null
  }

  async list(signal?: AbortSignal): Promise<InstaboxMachine[]> {
    const machines: InstaboxMachine[] = []
    const seenCursors = new Set<string>()
    let cursor: string | null = null
    do {
      if (cursor) {
        if (seenCursors.has(cursor) || seenCursors.size >= 50) {
          break
        }
        seenCursors.add(cursor)
      }
      const query: string = cursor ? `?cursor=${encodeURIComponent(cursor)}` : ''
      const page: z.infer<typeof InstaboxMachineListSchema> = await this.request(
        `/machines${query}`,
        InstaboxMachineListSchema,
        { signal }
      )
      machines.push(...page.machines)
      cursor = page.nextCursor
    } while (cursor)
    return machines
  }

  async get(id: string, signal?: AbortSignal): Promise<InstaboxMachine> {
    return this.request(`/machines/${encodeURIComponent(id)}`, InstaboxMachineSchema, { signal })
  }

  async create(args: CreateInstaboxMachineArgs): Promise<InstaboxMachine> {
    const raw = await this.requestRaw('/machines', {
      method: 'POST',
      body: JSON.stringify({
        name: args.name,
        templateId: 'agent-browser',
        metadata: args.labels,
        ...(args.vcpus ? { vcpus: args.vcpus } : {}),
        ...(args.memMiB ? { memMiB: args.memMiB } : {})
      }),
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': args.idempotencyKey },
      signal: args.signal
    })
    const op = InstaboxOperationSchema.safeParse(raw)
    if (op.success) {
      const done = await this.waitForOperation(op.data.id, args.signal)
      if (done.machine) {
        return done.machine
      }
      const machineId = done.machineId ?? op.data.machineId
      if (!machineId) {
        throw instaboxError(500, 'missing_machine_id', 'InstaBox did not return a machine ID.')
      }
      return this.get(machineId, args.signal)
    }
    return parseInstaboxResponse(raw, InstaboxMachineSchema)
  }

  async suspend(id: string, signal?: AbortSignal): Promise<void> {
    await this.postMachineAction(id, 'suspend', signal)
  }

  async wake(
    id: string,
    state: string,
    signal?: AbortSignal,
    deadline = Date.now() + DELETE_WAIT_MS
  ): Promise<void> {
    const action = state === 'paused' || state === 'suspended' ? 'resume' : 'start'
    try {
      await this.postMachineAction(id, action, signal)
    } catch (error) {
      if (isInstaboxOperationConflict(error) && Date.now() < deadline) {
        await abortableDelay(this.pollMs, signal)
        const latest = await this.get(id, signal)
        if (latest.state === 'running' || latest.state === 'ready') {
          return
        }
        return this.wake(id, latest.state, signal, deadline)
      }
      throw error
    }
  }

  async remove(
    id: string,
    signal?: AbortSignal,
    deadline = Date.now() + DELETE_WAIT_MS
  ): Promise<boolean> {
    try {
      const raw = await this.requestRaw(`/machines/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Idempotency-Key': crypto.randomUUID(), 'X-Confirm-Delete': id },
        signal
      })
      const op = InstaboxOperationSchema.safeParse(raw)
      if (op.success) {
        await this.waitForOperation(op.data.id, signal)
      }
      return true
    } catch (error) {
      if (error instanceof BoatApiError && error.status === 404) {
        return false
      }
      // A machine still being created or paused can't be deleted until that finishes.
      if (isInstaboxOperationConflict(error) && Date.now() < deadline) {
        await abortableDelay(this.pollMs, signal)
        return this.remove(id, signal, deadline)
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
      `/machines/${encodeURIComponent(id)}/files?${query.toString()}`,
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
      `/machines/${encodeURIComponent(id)}/exec`,
      InstaboxExecSchema,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Instabox-Exec-Keepalive': '1' },
        body: JSON.stringify({
          cmd: args.command,
          ...(args.env ? { envs: args.env } : {}),
          timeoutSeconds
        }),
        signal
      },
      (timeoutSeconds + 75) * 1000
    )
  }

  async createSshToken(id: string, signal?: AbortSignal): Promise<InstaboxSshAccess> {
    const raw = await this.request(
      `/machines/${encodeURIComponent(id)}/ssh-tokens`,
      InstaboxSshTokenSchema,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: 'Ceruden', noExpiry: true, background: true }),
        signal
      }
    )
    const parsed = parseInstaboxSshAccess(raw)
    if (!parsed) {
      throw instaboxError(500, 'missing_ssh', 'InstaBox did not return an SSH connection token.')
    }
    return parsed
  }

  private async postMachineAction(
    id: string,
    action: 'suspend' | 'resume' | 'start',
    signal?: AbortSignal
  ): Promise<void> {
    const raw = await this.requestRaw(`/machines/${encodeURIComponent(id)}/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() },
      body: '{}',
      signal
    })
    const op = InstaboxOperationSchema.safeParse(raw)
    if (op.success) {
      await this.waitForOperation(op.data.id, signal)
    }
  }

  private async waitForOperation(
    operationId: string,
    signal?: AbortSignal
  ): Promise<z.infer<typeof InstaboxOperationSchema>> {
    const deadline = Date.now() + OP_TIMEOUT_MS
    while (Date.now() < deadline) {
      const op = await this.request(
        `/operations/${encodeURIComponent(operationId)}?wait=25s`,
        InstaboxOperationSchema,
        { signal }
      )
      if (op.state === 'succeeded') {
        return op
      }
      if (op.state === 'failed') {
        const msg =
          typeof op.error === 'string'
            ? op.error
            : (op.error?.message ?? 'InstaBox operation failed.')
        const code = typeof op.error === 'object' && op.error ? (op.error.code ?? null) : null
        throw instaboxError(500, code, msg)
      }
      await abortableDelay(this.pollMs, signal)
    }
    throw instaboxError(504, 'timeout', 'InstaBox timed out waiting for machine.')
  }

  private async request<T>(
    path: string,
    schema: z.ZodType<T>,
    init: RequestInit = {},
    timeoutMs?: number
  ): Promise<T> {
    return parseInstaboxResponse(await this.requestRaw(path, init, timeoutMs), schema)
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
      response = await this.fetcher(`${this.base}${path}`, {
        ...init,
        signal,
        headers: { Authorization: `Bearer ${this.key}`, 'X-API-Key': this.key, ...init.headers }
      })
    } catch (error) {
      if (init.signal?.aborted) {
        throw error
      }
      throw toInstaboxNetworkError(error)
    }
    if (response.status === 204) {
      return null
    }
    const text = (await response.text()).trim()
    const body = text ? parseJson(text) : null
    // A long command's answer starts before it ends, so its failure arrives inside a 200.
    const late = InstaboxLateErrorSchema.safeParse(body)
    if (!response.ok || late.success) {
      const status = late.success ? late.data.status : response.status
      const { code, message } = extractInstaboxError(body, status)
      throw instaboxError(status, code, message)
    }
    return body
  }
}
