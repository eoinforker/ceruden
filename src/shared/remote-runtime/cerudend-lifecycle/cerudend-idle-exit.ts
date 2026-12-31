/** Managed SSH cerudend stops after 15 unused minutes like the relay; the next connect restarts it. */
import { z } from 'zod'
import { lazyZodSchema } from '../../schema/lazy-zod-schema'
import { CERUDEND_IDLE_TIMEOUT_ENV } from './cerudend-idle-exit-env'

export { CERUDEND_IDLE_TIMEOUT_ENV }

/** Test-only quiet period; a client forwards it to the servers it launches. */
export const CERUDEND_E2E_IDLE_TIMEOUT_ENV = 'CERUDEN_E2E_CERUDEND_IDLE_TIMEOUT_MS'
export const CERUDEND_IDLE_EXIT_TIMEOUT_MS = 15 * 60_000
const CERUDEND_E2E_IDLE_TIMEOUT_MAX_MS = 60 * 60_000

export function readCerudendE2EIdleTimeoutMs(env: NodeJS.ProcessEnv): number | null {
  const raw = env[CERUDEND_E2E_IDLE_TIMEOUT_ENV]
  const value = raw ? Number(raw) : Number.NaN
  return Number.isSafeInteger(value) && value >= 1 && value <= CERUDEND_E2E_IDLE_TIMEOUT_MAX_MS
    ? value
    : null
}

const CERUDEND_IDLE_TIMEOUT_MIN_MS = 60_000
/** WSL hosts: an idle cerudend holds the distro's VM (about 1.2 GB); a cold reopen costs about 4 s. */
export const WSL_CERUDEND_IDLE_EXIT_TIMEOUT_MS = 5 * 60_000

/** Only shortens the default; anything unset, malformed or under a minute keeps it. */
export function readCerudendIdleTimeoutMs(env: NodeJS.ProcessEnv): number | null {
  const raw = env[CERUDEND_IDLE_TIMEOUT_ENV]
  const value = raw ? Number(raw) : Number.NaN
  return Number.isSafeInteger(value) &&
    value >= CERUDEND_IDLE_TIMEOUT_MIN_MS &&
    value <= CERUDEND_IDLE_EXIT_TIMEOUT_MS
    ? value
    : null
}

/** Written to the data root just before an idle stop; the next start reports and clears it. */
export const CERUDEND_IDLE_STOP_RECORD_FILENAME = 'cerudend-idle-stop.json'

export const CerudendIdleStopRecordSchema = lazyZodSchema(() =>
  z.object({
    schemaVersion: z.literal(1),
    kind: z.literal('cerudend_idle_stop'),
    pid: z.number().int().positive(),
    version: z.string().max(255),
    quietSince: z.iso.datetime({ offset: true }),
    stoppedAt: z.iso.datetime({ offset: true }),
    idleTimeoutMs: z.number().int().positive()
  })
)

export type CerudendIdleStopRecord = z.infer<typeof CerudendIdleStopRecordSchema>

/**
 * In a WSL distro's data root (`~/.ceruden`): cerudend's pid, written on an idle stop that left no
 * terminal daemon. The distro holder ends once that pid exits, so WSL may stop the idle distro.
 */
export const CERUDEND_WSL_HOLDER_RELEASE_FILENAME = 'wsl-holder-release'

/** Beside the release request: the first few things keeping an idle distro held, one line. */
export const CERUDEND_WSL_HOLDER_BLOCKED_FILENAME = 'wsl-holder-blocked'
