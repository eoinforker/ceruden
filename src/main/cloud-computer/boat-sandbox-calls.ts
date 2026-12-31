// Boat calls with the outcomes Ceruden treats as normal: an already deleted machine, a trial's limit.
import {
  EphemeralVmFailureError,
  ephemeralVmFailure
} from '../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-failure-copy'
import type { BoatApiClient, BoatSandbox } from './boat-api-client'
import { BoatApiError } from './boat-api-errors'

/** The longest a free trial allows, and how long an abandoned create can run before it stops itself. */
export const START_TTL_SECONDS = 2 * 60 * 60

export async function getSandbox(
  client: BoatApiClient,
  id: string,
  signal: AbortSignal | undefined
): Promise<BoatSandbox> {
  const sandbox = await client.get(id, signal)
  if (sandbox.dataExpiredAt) {
    throw new EphemeralVmFailureError(ephemeralVmFailure('cloudComputerFilesExpired'))
  }
  return sandbox
}

/** False when Boat doesn't know the computer: already deleted, or on another account. */
export async function deleteSandbox(
  client: BoatApiClient,
  id: string,
  signal?: AbortSignal
): Promise<boolean> {
  try {
    await client.delete(id, signal)
    return true
  } catch (error) {
    if (!(error instanceof BoatApiError) || error.status !== 404) {
      throw error
    }
    return false
  }
}

export async function withinTrialLimit<T>(
  ttlSeconds: number | null,
  call: (ttlSeconds: number | null) => Promise<T>
): Promise<T> {
  try {
    return await call(ttlSeconds)
  } catch (error) {
    if (error instanceof BoatApiError && error.code === 'trial_auto_stop_required') {
      return call(START_TTL_SECONDS)
    }
    throw error
  }
}

/** A failure keeps the short start timer, which costs less than the user asked for, never more. */
export async function setSleepTimer(
  client: BoatApiClient,
  id: string,
  ttlSeconds: number | null,
  signal: AbortSignal | undefined,
  write: (line: string) => void
): Promise<void> {
  try {
    await withinTrialLimit(ttlSeconds, (ttl) => client.setTtl(id, ttl, signal))
  } catch {
    signal?.throwIfAborted()
    write('Couldn’t set the sleep timer, so it sleeps after 2 hours')
  }
}
