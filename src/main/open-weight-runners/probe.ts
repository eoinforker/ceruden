// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import { sanitizeDesignUrl } from '../design-audit/design-engine'
import { LOCAL_RUNNERS, type LocalRunnerSpec, type LocalRunnerId } from './catalog'
import { extractProbedModels, readBoundedResponseJson } from './probe-response'
import {
  DEFAULT_LOCAL_RUNNER_PROBE_TIMEOUT_MS,
  isLocalRunnerId,
  isLoopbackRunnerUrl,
  LOCAL_RUNNER_MAP,
  LOOPBACK_REQUIRED_ERROR,
  MAX_LOCAL_RUNNER_PROBE_BYTES,
  MAX_LOCAL_RUNNER_PROBE_TIMEOUT_MS,
  MIN_LOCAL_RUNNER_PROBE_TIMEOUT_MS,
  safeInt,
  sanitizeLabel
} from './validation'

export type LocalRunnerFetchFn = (
  input: string | URL | Request,
  init?: RequestInit
) => Promise<Response>

export type LocalRunnerProbeResult = {
  readonly id: LocalRunnerId
  readonly name: string
  readonly baseUrl: string
  readonly probeUrl: string
  readonly reachable: boolean
  readonly statusCode?: number
  readonly latencyMs: number
  readonly models: readonly string[]
  readonly error?: string
}

export type ProbeLocalRunnersOptions = {
  readonly timeoutMs?: number
  readonly runners?: readonly LocalRunnerId[]
  readonly fetchFn?: LocalRunnerFetchFn
  readonly baseUrls?: Partial<Record<LocalRunnerId, string>>
}

async function probeSingleLocalRunner(
  spec: LocalRunnerSpec,
  options: {
    readonly timeoutMs: number
    readonly fetchFn: LocalRunnerFetchFn | undefined
    readonly hasOverride: boolean
    readonly rawOverride: unknown
  }
): Promise<LocalRunnerProbeResult> {
  let baseUrl = spec.defaultBaseUrl
  if (options.hasOverride) {
    const raw = options.rawOverride
    const displayBase = typeof raw === 'string' ? sanitizeDesignUrl(raw).replace(/\/+$/, '') : ''
    if (
      typeof raw !== 'string' ||
      !isLoopbackRunnerUrl(raw) ||
      !displayBase ||
      !isLoopbackRunnerUrl(displayBase)
    ) {
      return {
        id: spec.id,
        name: spec.name,
        baseUrl: displayBase,
        probeUrl: '',
        reachable: false,
        latencyMs: 0,
        models: [],
        error: LOOPBACK_REQUIRED_ERROR
      }
    }
    baseUrl = displayBase
  }

  let probeUrl = ''
  try {
    const parsedBase = new URL(baseUrl)
    const trimmedPath = parsedBase.pathname.replace(/\/+$/, '').replace(/\/v1$/i, '')
    probeUrl = `${parsedBase.origin}${trimmedPath}${spec.probePath}`
  } catch {
    return {
      id: spec.id,
      name: spec.name,
      baseUrl: '',
      probeUrl: '',
      reachable: false,
      latencyMs: 0,
      models: [],
      error: LOOPBACK_REQUIRED_ERROR
    }
  }

  if (!isLoopbackRunnerUrl(probeUrl)) {
    return {
      id: spec.id,
      name: spec.name,
      baseUrl,
      probeUrl: '',
      reachable: false,
      latencyMs: 0,
      models: [],
      error: LOOPBACK_REQUIRED_ERROR
    }
  }

  if (typeof options.fetchFn !== 'function') {
    return {
      id: spec.id,
      name: spec.name,
      baseUrl,
      probeUrl,
      reachable: false,
      latencyMs: 0,
      models: [],
      error: 'Fetch API unavailable'
    }
  }

  const startedAt = Date.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs)
  try {
    const response = await options.fetchFn(probeUrl, {
      method: 'GET',
      headers: { accept: 'application/json' },
      redirect: 'manual',
      signal: controller.signal
    })
    const latencyMs = Math.max(0, Date.now() - startedAt)
    if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
      await response.body?.cancel?.().catch(() => {})
      return {
        id: spec.id,
        name: spec.name,
        baseUrl,
        probeUrl,
        reachable: false,
        statusCode: response.status || undefined,
        latencyMs,
        models: [],
        error: 'Redirects are not followed during live probing'
      }
    }
    if (!response.ok) {
      await response.body?.cancel?.().catch(() => {})
      return {
        id: spec.id,
        name: spec.name,
        baseUrl,
        probeUrl,
        reachable: false,
        statusCode: response.status,
        latencyMs,
        models: [],
        error: `HTTP ${response.status}`
      }
    }
    let payload: unknown
    try {
      payload = await readBoundedResponseJson(response, MAX_LOCAL_RUNNER_PROBE_BYTES)
    } catch (parseError) {
      const msg =
        parseError instanceof Error && parseError.message.includes('exceeded')
          ? parseError.message
          : 'Invalid JSON response from runner endpoint'
      return {
        id: spec.id,
        name: spec.name,
        baseUrl,
        probeUrl,
        reachable: false,
        statusCode: response.status,
        latencyMs: Math.max(0, Date.now() - startedAt),
        models: [],
        error: msg
      }
    }
    return {
      id: spec.id,
      name: spec.name,
      baseUrl,
      probeUrl,
      reachable: true,
      statusCode: response.status,
      latencyMs: Math.max(0, Date.now() - startedAt),
      models: extractProbedModels(spec.id, payload)
    }
  } catch (error) {
    const latencyMs = Math.max(0, Date.now() - startedAt)
    const message = controller.signal.aborted
      ? `Timed out after ${options.timeoutMs}ms`
      : sanitizeLabel(
          error instanceof Error ? error.message : String(error),
          160,
          'Connection failed'
        )
    return {
      id: spec.id,
      name: spec.name,
      baseUrl,
      probeUrl,
      reachable: false,
      latencyMs,
      models: [],
      error: message === '[redacted]' ? 'Connection failed' : message
    }
  } finally {
    clearTimeout(timer)
  }
}

export async function probeLocalRunners(
  options?: ProbeLocalRunnersOptions
): Promise<LocalRunnerProbeResult[]> {
  const timeoutMs = safeInt(
    options?.timeoutMs,
    DEFAULT_LOCAL_RUNNER_PROBE_TIMEOUT_MS,
    MIN_LOCAL_RUNNER_PROBE_TIMEOUT_MS,
    MAX_LOCAL_RUNNER_PROBE_TIMEOUT_MS
  )
  const fetchFn = (options?.fetchFn ?? globalThis.fetch) as LocalRunnerFetchFn | undefined
  const baseUrls = options?.baseUrls

  let targets: readonly LocalRunnerSpec[]
  if (options?.runners !== undefined) {
    const seen = new Set<LocalRunnerId>()
    const selected: LocalRunnerSpec[] = []
    for (const candidate of options.runners) {
      if (!isLocalRunnerId(candidate) || seen.has(candidate)) {
        continue
      }
      seen.add(candidate)
      selected.push(LOCAL_RUNNER_MAP.get(candidate)!)
    }
    targets = selected
  } else {
    targets = LOCAL_RUNNERS
  }

  return await Promise.all(
    targets.map((spec) => {
      const hasOverride =
        baseUrls !== undefined &&
        Object.hasOwn(baseUrls, spec.id) &&
        baseUrls[spec.id] !== undefined
      return probeSingleLocalRunner(spec, {
        timeoutMs,
        fetchFn,
        hasOverride,
        rawOverride: hasOverride ? baseUrls[spec.id] : undefined
      })
    })
  )
}
