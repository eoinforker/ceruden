import type {
  CrashEnvelope,
  CrashEventKind,
  CrashProcessRole
} from '../../shared/crash-ops/crash-diagnostics-format'
import { buildCrashEnvelope } from './crash-envelope'
import { writeCrashEnvelope } from './crash-ring-buffer'

export type CaptureCrashOpsInput = {
  role: CrashProcessRole
  kind: CrashEventKind
  error: unknown
  dir?: string
  appVersion?: string
  timestampMs?: number
  uptimeSec?: number
}

/** Loaded lazily only when an uncaught exception or unhandled rejection fires. */
export async function captureAndWriteCrashEnvelope(
  input: CaptureCrashOpsInput
): Promise<CrashEnvelope | null> {
  try {
    const envelope = buildCrashEnvelope({
      role: input.role,
      kind: input.kind,
      error: input.error,
      appVersion: input.appVersion,
      timestampMs: input.timestampMs,
      uptimeSec: input.uptimeSec
    })
    await writeCrashEnvelope(envelope, {
      dir: input.dir,
      timestampMs: input.timestampMs
    })
    return envelope
  } catch {
    // Crash persistence must never trigger a secondary fault.
    return null
  }
}
