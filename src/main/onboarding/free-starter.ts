import type {
  ManagedRuntimeInstallState,
  ManagedRuntimeOperation
} from '../../shared/agent-launch/installation/managed-runtime-install'
import {
  FREE_STARTER_AGENT,
  FREE_STARTER_MODEL,
  type FreeStarterErrorCode,
  type FreeStarterSetupResult
} from '../../shared/onboarding/free-starter'
import {
  ensureOpenCodeFreeStarterConfig,
  type EnsureOpenCodeFreeStarterConfigResult
} from './free-starter-config'

const OFFLINE_ERROR_PATTERN =
  /\b(?:ENOTFOUND|EAI_AGAIN|ENETUNREACH|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EHOSTUNREACH|ERR_NETWORK)\b|fetch failed|timed out|offline|network|socket hang up|could not reach|couldn't reach|unable to connect|dns/i

const OFFLINE_MESSAGE =
  "You appear to be offline, or OpenCode couldn't be downloaded right now. Check your connection and try again, or connect Claude Code, Codex, or Gemini instead."

const CANCELLED_MESSAGE =
  'Free starter setup was cancelled. You can try again anytime, or connect Claude Code, Codex, or Gemini instead.'

const UNSUPPORTED_PLATFORM_MESSAGE =
  "One-click free starter setup isn't available on this platform yet. Connect Claude Code, Codex, or Gemini instead."

const GENERIC_INSTALL_FAILED_MESSAGE =
  "OpenCode couldn't be installed right now. Try again, or connect Claude Code, Codex, or Gemini instead."

export type FreeStarterInstallOutcome =
  | { phase: 'succeeded' }
  | { phase: 'cancelled' }
  | { phase: 'failed'; error?: string }

export type FreeStarterDeps = {
  getInstallationStatus: () => Promise<Pick<ManagedRuntimeInstallState, 'available' | 'source'>>
  installAndWait: (signal?: AbortSignal) => Promise<FreeStarterInstallOutcome>
  ensureConfig?: (model: string) => Promise<EnsureOpenCodeFreeStarterConfigResult>
  refreshAgents: () => Promise<readonly string[]>
  setDefaultAgentIfUnset?: (agent: typeof FREE_STARTER_AGENT) => void
}

export type FreeStarterInstallationLike = {
  status: (fresh?: boolean) => Promise<ManagedRuntimeInstallState>
  install: () => ManagedRuntimeOperation
  cancel: (operationId: string) => Promise<ManagedRuntimeOperation | null>
  subscribe: (onChange: () => void) => () => void
}

export function classifyFreeStarterFailure(rawError: string | undefined): {
  code: Extract<FreeStarterErrorCode, 'offline' | 'install_failed'>
  message: string
  retryable: boolean
} {
  const cleaned = rawError?.trim() ?? ''
  if (cleaned && OFFLINE_ERROR_PATTERN.test(cleaned)) {
    return { code: 'offline', message: OFFLINE_MESSAGE, retryable: true }
  }
  return {
    code: 'install_failed',
    message: cleaned
      ? `${cleaned} You can try again, or connect Claude Code, Codex, or Gemini instead.`
      : GENERIC_INSTALL_FAILED_MESSAGE,
    retryable: true
  }
}

/** Event-driven wait for a managed CLI installation operation (zero timers, zero polling). */
export async function waitForManagedCliInstall(
  installation: FreeStarterInstallationLike,
  signal?: AbortSignal
): Promise<FreeStarterInstallOutcome> {
  if (signal?.aborted) {
    return { phase: 'cancelled' }
  }
  const operation = installation.install()
  return await new Promise<FreeStarterInstallOutcome>((resolve) => {
    let settled = false
    let checking = false
    let recheck = false
    let unsubscribe = () => {}

    const finish = (outcome: FreeStarterInstallOutcome) => {
      if (settled) {
        return
      }
      settled = true
      signal?.removeEventListener('abort', onAbort)
      unsubscribe()
      resolve(outcome)
    }

    const inspect = async () => {
      if (settled) {
        return
      }
      if (checking) {
        recheck = true
        return
      }
      checking = true
      try {
        do {
          recheck = false
          const state = await installation.status(false)
          const current = state.operation
          if (!current || current.id !== operation.id) {
            if (state.source === 'managed' || state.source === 'external') {
              finish({ phase: 'succeeded' })
              return
            }
            continue
          }
          if (current.phase === 'succeeded') {
            finish({ phase: 'succeeded' })
            return
          }
          if (current.phase === 'cancelled') {
            finish({ phase: 'cancelled' })
            return
          }
          if (current.phase === 'failed') {
            finish({ phase: 'failed', error: current.error })
            return
          }
        } while (recheck && !settled)
      } catch (error) {
        finish({
          phase: 'failed',
          error: error instanceof Error ? error.message : String(error)
        })
      } finally {
        checking = false
      }
    }

    const onAbort = () => {
      void installation.cancel(operation.id).then(
        (result) => {
          if (result?.phase === 'succeeded') {
            finish({ phase: 'succeeded' })
          } else {
            finish({ phase: 'cancelled' })
          }
        },
        () => finish({ phase: 'cancelled' })
      )
    }

    unsubscribe = installation.subscribe(() => {
      void inspect()
    })
    signal?.addEventListener('abort', onAbort, { once: true })
    void inspect()
  })
}

/**
 * Explicit, user-triggered 1-click free starter bootstrap:
 * - Idempotent when OpenCode is already installed (external or managed).
 * - Downloads OpenCode via Ceruden's managed CLI installer only when missing.
 * - Configures the free no-account OpenCode Zen model without overwriting existing credentials.
 */
export async function setupFreeStarter(
  deps: FreeStarterDeps,
  options: { model?: string; signal?: AbortSignal } = {}
): Promise<FreeStarterSetupResult> {
  if (options.signal?.aborted) {
    return { ok: false, code: 'cancelled', message: CANCELLED_MESSAGE, retryable: true }
  }
  const requestedModel = options.model?.trim() || FREE_STARTER_MODEL
  let status: Pick<ManagedRuntimeInstallState, 'available' | 'source'>
  try {
    status = await deps.getInstallationStatus()
  } catch (error) {
    const failure = classifyFreeStarterFailure(
      error instanceof Error ? error.message : String(error)
    )
    return { ok: false, ...failure }
  }

  let installedNow = false
  let source: 'external' | 'managed'

  if (status.source === 'external' || status.source === 'managed') {
    source = status.source
  } else {
    if (!status.available) {
      return {
        ok: false,
        code: 'unsupported_platform',
        message: UNSUPPORTED_PLATFORM_MESSAGE,
        retryable: false
      }
    }
    let outcome: FreeStarterInstallOutcome
    try {
      outcome = await deps.installAndWait(options.signal)
    } catch (error) {
      const failure = classifyFreeStarterFailure(
        error instanceof Error ? error.message : String(error)
      )
      return { ok: false, ...failure }
    }
    if (outcome.phase === 'cancelled') {
      return { ok: false, code: 'cancelled', message: CANCELLED_MESSAGE, retryable: true }
    }
    if (outcome.phase === 'failed') {
      return { ok: false, ...classifyFreeStarterFailure(outcome.error) }
    }
    installedNow = true
    source = 'managed'
  }

  const ensureConfig =
    deps.ensureConfig ?? ((model: string) => ensureOpenCodeFreeStarterConfig({ model }))
  const config = await ensureConfig(requestedModel)
  const detected = await deps.refreshAgents().catch(() => [FREE_STARTER_AGENT])
  const agents = detected.includes(FREE_STARTER_AGENT)
    ? [...detected]
    : [...detected, FREE_STARTER_AGENT]
  deps.setDefaultAgentIfUnset?.(FREE_STARTER_AGENT)

  return {
    ok: true,
    agent: FREE_STARTER_AGENT,
    model: config.model,
    installedNow,
    source,
    configAction: config.action,
    agents
  }
}
