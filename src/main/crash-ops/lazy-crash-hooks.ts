import process from 'node:process'
import type {
  CrashEventKind,
  CrashProcessRole
} from '../../shared/crash-ops/crash-diagnostics-format'

const REJECTION_WINDOW_MS = 60_000
const REJECTION_WINDOW_MAX = 20
const EARLY_FATAL_EXIT_TIMEOUT_MS = 500

export type InstallLazyCrashOpsHooksOptions = {
  dir?: string
  now?: () => number
  exitProcess?: (code: number) => void
}

function readErrorCode(error: unknown): unknown {
  try {
    if (error === null || (typeof error !== 'object' && typeof error !== 'function')) {
      return undefined
    }
    return Reflect.get(error, 'code')
  } catch {
    return undefined
  }
}

function isBenignPipeError(error: unknown): boolean {
  const code = readErrorCode(error)
  return code === 'EPIPE' || code === 'EIO'
}

/** Lazy/zero-cost capture entrypoint: imports scrubbing & fs only after an error fires. */
export async function captureCrashOpsError(
  role: CrashProcessRole,
  kind: CrashEventKind,
  error: unknown,
  options: { dir?: string; timestampMs?: number } = {}
): Promise<void> {
  if (
    !options.dir &&
    process.env.VITEST &&
    !process.env.CERUDEN_USER_DATA_PATH &&
    !process.env.CERUDEN_USER_DATA
  ) {
    return
  }
  try {
    const { captureAndWriteCrashEnvelope } = await import('./crash-capture-runtime')
    await captureAndWriteCrashEnvelope({
      role,
      kind,
      error,
      dir: options.dir,
      timestampMs: options.timestampMs
    })
  } catch {
    // Never turn a diagnostic write failure into a recursive crash.
  }
}

/**
 * Installs uncaughtException & unhandledRejection hooks with zero startup I/O, zero timers,
 * and zero heavy imports until an error actually fires.
 */
export function installLazyCrashOpsHooks(
  role: CrashProcessRole,
  options: InstallLazyCrashOpsHooksOptions = {}
): () => void {
  const now = options.now ?? Date.now
  const exitProcess = options.exitProcess ?? ((code: number) => process.exit(code))
  let windowStartedAt = 0
  let windowCount = 0
  let fatalCaptured = false

  const onUnhandledRejection = (reason: unknown): void => {
    const current = now()
    if (current < windowStartedAt || current - windowStartedAt >= REJECTION_WINDOW_MS) {
      windowStartedAt = current
      windowCount = 0
    }
    if (windowCount >= REJECTION_WINDOW_MAX) {
      return
    }
    windowCount += 1
    void captureCrashOpsError(role, 'unhandledRejection', reason, {
      dir: options.dir,
      timestampMs: current
    })
  }

  const onUncaughtException = (error: unknown): void => {
    if (isBenignPipeError(error) || fatalCaptured) {
      return
    }
    fatalCaptured = true
    const writePromise = captureCrashOpsError(role, 'uncaughtException', error, {
      dir: options.dir,
      timestampMs: now()
    })
    // If another fatal listener is already installed (e.g. cerudend/main quit guard), let it manage exit.
    if (process.listenerCount('uncaughtException') > 1) {
      void writePromise
      return
    }
    const fallbackTimer = setTimeout(() => exitProcess(1), EARLY_FATAL_EXIT_TIMEOUT_MS)
    fallbackTimer.unref()
    void writePromise.finally(() => {
      clearTimeout(fallbackTimer)
      exitProcess(1)
    })
  }

  process.on('unhandledRejection', onUnhandledRejection)
  process.on('uncaughtException', onUncaughtException)

  return () => {
    process.off('unhandledRejection', onUnhandledRejection)
    process.off('uncaughtException', onUncaughtException)
  }
}
