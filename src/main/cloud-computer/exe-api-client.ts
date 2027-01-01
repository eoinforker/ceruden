// exe.dev HTTPS API client (https://exe.dev/docs/https-api).
import { z } from 'zod'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import { getMainHttpClient, type MainHttpClient } from '../network/http-client'
import { BoatApiError, parseJson } from './boat-api-errors'
import type {
  CloudComputerCommandResult,
  CloudComputerExecClient
} from './cloud-computer-exec-client'

export const EXE_API_ENDPOINT = 'https://exe.dev/exec'
const UPLOAD_CHUNK_BYTES = 36 * 1024

export type ExeFetch = MainHttpClient['fetch']

const defaultFetch: ExeFetch = (url, init) =>
  getMainHttpClient().fetch(url, { ...init, credentials: 'omit' })

const ExeVmSchema = lazyZodSchema(() =>
  z.object({
    vm_name: z.string().nullish().catch(null),
    name: z.string().nullish().catch(null),
    status: z.string().nullish().catch(null),
    state: z.string().nullish().catch(null),
    ssh_dest: z.string().nullish().catch(null),
    tags: z.array(z.string()).nullish().catch(null),
    vcpus: z.number().nullish().catch(null),
    cpus: z.number().nullish().catch(null),
    created_at: z.string().nullish().catch(null)
  })
)

export type ExeVm = {
  name: string
  status: string
  sshDest: string | null
  tags: string[]
  vcpus: number | null
  createdAt: string | null
}

const ExeVmListSchema = lazyZodSchema(() =>
  z.union([z.array(ExeVmSchema), z.object({ vms: z.array(ExeVmSchema) }).transform((v) => v.vms)])
)

const WhoAmISchema = lazyZodSchema(() =>
  z.object({
    user_id: z.string().nullish().catch(null),
    id: z.string().nullish().catch(null),
    email: z.string().nullish().catch(null),
    user: z.string().nullish().catch(null)
  })
)

const NdjsonFrameSchema = lazyZodSchema(() =>
  z.object({
    stdout: z.string().optional(),
    stderr: z.string().optional(),
    exit_code: z.number().optional(),
    exitCode: z.number().optional(),
    error: z.string().optional()
  })
)

function normalizeVm(raw: z.infer<typeof ExeVmSchema>): ExeVm | null {
  const name = raw.vm_name ?? raw.name
  if (!name) {
    return null
  }
  return {
    name,
    status: raw.status ?? raw.state ?? 'unknown',
    sshDest: raw.ssh_dest ?? null,
    tags: raw.tags ?? [],
    vcpus: raw.vcpus ?? raw.cpus ?? null,
    createdAt: raw.created_at ?? null
  }
}

export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`
}

export function sanitizeExeVmName(raw: string, instanceId: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24)
  const suffix =
    instanceId
      .replace(/[^a-z0-9]/gi, '')
      .toLowerCase()
      .slice(0, 8) || 'vm'
  return `ceru-${slug || 'ws'}-${suffix}`.slice(0, 48)
}

export function parseExeNdjson(body: string): CloudComputerCommandResult {
  const stdoutChunks: Buffer[] = []
  const stderrChunks: Buffer[] = []
  let exitCode: number | null = null
  for (const line of body.split('\n')) {
    const trimmed = line.trim()
    if (!trimmed) {
      continue
    }
    const parsed = NdjsonFrameSchema.safeParse(parseJson(trimmed))
    if (!parsed.success) {
      continue
    }
    if (parsed.data.stdout) {
      stdoutChunks.push(Buffer.from(parsed.data.stdout, 'base64'))
    }
    if (parsed.data.stderr) {
      stderrChunks.push(Buffer.from(parsed.data.stderr, 'base64'))
    }
    if (parsed.data.exit_code !== undefined) {
      exitCode = parsed.data.exit_code
    } else if (parsed.data.exitCode !== undefined) {
      exitCode = parsed.data.exitCode
    }
    if (parsed.data.error) {
      stderrChunks.push(Buffer.from(`${parsed.data.error}\n`, 'utf8'))
      exitCode = exitCode ?? 1
    }
  }
  return {
    stdout: Buffer.concat(stdoutChunks).toString('utf8'),
    stderr: Buffer.concat(stderrChunks).toString('utf8'),
    exitCode: exitCode ?? 0,
    timedOut: false
  }
}

function extractExeError(body: unknown, status: number): { code: string | null; message: string } {
  if (body && typeof body === 'object') {
    const code = 'code' in body && typeof body.code === 'string' ? body.code : null
    const message =
      'error' in body && typeof body.error === 'string'
        ? body.error
        : 'message' in body && typeof body.message === 'string'
          ? body.message
          : `exe.dev returned HTTP ${status}`
    return { code, message }
  }
  return { code: null, message: `exe.dev returned HTTP ${status}` }
}

export class ExeApiClient implements CloudComputerExecClient {
  private readonly endpoint: string
  private readonly fetcher: ExeFetch

  constructor(
    private readonly token: string,
    options: { endpoint?: string; fetch?: ExeFetch } = {}
  ) {
    this.endpoint = options.endpoint ?? EXE_API_ENDPOINT
    this.fetcher = options.fetch ?? defaultFetch
  }

  async accountId(signal?: AbortSignal): Promise<string | null> {
    const raw = await this.execJson('whoami', signal)
    const parsed = WhoAmISchema.safeParse(raw)
    if (!parsed.success) {
      return null
    }
    return parsed.data.user_id ?? parsed.data.id ?? parsed.data.email ?? parsed.data.user ?? null
  }

  async list(signal?: AbortSignal): Promise<ExeVm[]> {
    const raw = await this.execJson('ls', signal)
    const list = ExeVmListSchema.safeParse(raw)
    if (!list.success) {
      return []
    }
    return list.data.map(normalizeVm).filter((vm): vm is ExeVm => vm !== null)
  }

  async create(args: {
    name: string
    vcpus: number
    memoryGB: number
    tags: string[]
    signal?: AbortSignal
  }): Promise<ExeVm> {
    const tagFlags = args.tags.map((tag) => `--tag=${shellQuote(tag)}`).join(' ')
    const cmd =
      `new --sandbox --name=${shellQuote(args.name)} --cpu=${args.vcpus} --memory=${args.memoryGB}g ${tagFlags}`.trim()
    const raw = await this.execJson(cmd, args.signal)
    const parsed = ExeVmSchema.safeParse(raw)
    const normalized = parsed.success ? normalizeVm(parsed.data) : null
    return (
      normalized ?? {
        name: args.name,
        status: 'running',
        sshDest: `${args.name}.exe.xyz`,
        tags: args.tags,
        vcpus: args.vcpus,
        createdAt: null
      }
    )
  }

  async pause(name: string, signal?: AbortSignal): Promise<void> {
    await this.execJson(`pause ${shellQuote(name)}`, signal)
  }

  async resume(name: string, signal?: AbortSignal): Promise<void> {
    await this.execJson(`resume ${shellQuote(name)}`, signal)
  }

  async remove(name: string, signal?: AbortSignal): Promise<boolean> {
    try {
      await this.execJson(`rm ${shellQuote(name)}`, signal)
      return true
    } catch (error) {
      if (error instanceof BoatApiError && (error.status === 404 || error.status === 422)) {
        return false
      }
      throw error
    }
  }

  async run(
    vmName: string,
    args: { command: string; env?: Record<string, string>; timeoutSeconds?: number },
    signal?: AbortSignal
  ): Promise<CloudComputerCommandResult> {
    const envPrefix = args.env
      ? Object.entries(args.env)
          .filter(([k]) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(k))
          .map(([k, v]) => `${k}=${shellQuote(v)}`)
          .join(' ')
      : ''
    const remoteCmd = envPrefix ? `${envPrefix} ${args.command}` : args.command
    const timeoutSeconds = Math.min(600, Math.max(10, args.timeoutSeconds ?? 300))
    const text = await this.execRaw(`ssh ${shellQuote(vmName)} ${shellQuote(remoteCmd)}`, {
      accept: 'application/x-ndjson',
      signal,
      timeoutMs: (timeoutSeconds + 75) * 1000
    })
    return parseExeNdjson(text)
  }

  async upload(
    vmName: string,
    remotePath: string,
    bytes: Uint8Array,
    signal?: AbortSignal
  ): Promise<void> {
    // exe.dev POST /exec has a 64 KiB body cap, so stream 36 KiB raw (~48 KiB base64) chunks.
    const runUploadStep = async (command: string): Promise<void> => {
      const res = await this.run(vmName, { command }, signal)
      if (res.exitCode !== 0) {
        throw new BoatApiError(
          500,
          'upload_failed',
          res.stderr || 'Failed to upload file to exe.dev VM.',
          null,
          'exe.dev'
        )
      }
    }
    if (bytes.length === 0) {
      await runUploadStep(`: > ${shellQuote(remotePath)}`)
      return
    }
    await this.run(vmName, { command: `rm -f ${shellQuote(remotePath)}` }, signal)
    for (let offset = 0; offset < bytes.length; offset += UPLOAD_CHUNK_BYTES) {
      const slice = Buffer.from(bytes.subarray(offset, offset + UPLOAD_CHUNK_BYTES)).toString(
        'base64'
      )
      const op = offset === 0 ? '>' : '>>'
      await runUploadStep(
        `printf '%s' ${shellQuote(slice)} | base64 -d ${op} ${shellQuote(remotePath)}`
      )
    }
  }

  private async execJson(command: string, signal?: AbortSignal): Promise<unknown> {
    const text = await this.execRaw(command, { accept: 'application/json', signal })
    return text.trim() ? parseJson(text) : null
  }

  private async execRaw(
    command: string,
    options: { accept: string; signal?: AbortSignal; timeoutMs?: number }
  ): Promise<string> {
    const timeout = AbortSignal.timeout(options.timeoutMs ?? 60_000)
    const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
    let response: Response
    try {
      response = await this.fetcher(this.endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'text/plain; charset=utf-8',
          Accept: options.accept
        },
        body: command,
        signal
      })
    } catch (error) {
      if (options.signal?.aborted) {
        throw error
      }
      if (error instanceof Error && error.name === 'TimeoutError') {
        throw new BoatApiError(null, 'timeout', 'exe.dev timed out.', null, 'exe.dev')
      }
      throw new BoatApiError(
        null,
        'network_error',
        error instanceof Error ? error.message : 'Network error',
        null,
        'exe.dev'
      )
    }
    const text = await response.text()
    if (!response.ok) {
      const body = text.trim() ? parseJson(text) : null
      const { code, message } = extractExeError(body, response.status)
      throw new BoatApiError(response.status, code, message, null, 'exe.dev')
    }
    return text
  }
}
