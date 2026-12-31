// Pure conversions between Boat's answers and what a runtime record stores.
import { posix } from 'node:path'
import type {
  EphemeralVmRecipeContext,
  EphemeralVmRecipeStartFailure
} from '../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipe-runner'
import {
  EphemeralVmFailureError,
  ephemeralVmFailure,
  ephemeralVmFailureFromError,
  type EphemeralVmFailure,
  type EphemeralVmFailureCode
} from '../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-failure-copy'
import type { EphemeralVmRecipeResult } from '../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-recipes'
import type {
  CloudComputerPreferences,
  CloudComputerProvider
} from '../../shared/cloud-computer/cloud-computer'
import { BoatApiError } from './boat-api-errors'
import { ProjectCopyError } from './cloud-computer-project-copy'

/** Ceruden Cloud sleeps a computer once its agents finish, so it needs no timer from here. */
export function ttlSecondsOf(
  preferences: CloudComputerPreferences,
  provider?: CloudComputerProvider
): number | null {
  return preferences.stopAfterHours === null || provider === 'ceruden-cloud'
    ? null
    : preferences.stopAfterHours * 3600
}

export function machineName(context: EphemeralVmRecipeContext): string {
  return (context.workspaceName?.trim() || folderName(context.repoPath)).slice(0, 60)
}

export function folderName(repoPath: string): string {
  const base = posix.basename(repoPath.replaceAll('\\', '/'))
  // A leading dot or dash would hide the folder or read as a flag.
  return base.replace(/[^\w.-]+/g, '-').replace(/^[.-]+/, '') || 'project'
}

export function parseEndpoint(
  endpoint: string | null | undefined
): { host: string; port: number } | null {
  const match = /^\[?([^\]]+?)\]?:(\d{1,5})$/.exec(endpoint ?? '')
  const port = Number(match?.[2])
  return match && port > 0 && port <= 65_535 ? { host: match[1], port } : null
}

export function parseHostKey(line: string): { keyType: string; key: Buffer } | null {
  const [keyType, encoded] = line.trim().split(/\s+/)
  const key = Buffer.from(encoded ?? '', 'base64')
  // The blob repeats its own type; a mismatch means the line isn't a host key.
  const nameLength = key.length > 4 ? key.readUInt32BE(0) : 0
  return keyType && key.subarray(4, 4 + nameLength).toString('ascii') === keyType
    ? { keyType, key }
    : null
}

export function readUserData(
  result: EphemeralVmRecipeResult | undefined,
  key: string
): string | null {
  const value = result?.userData?.[key]
  return typeof value === 'string' && value ? value : null
}

export function sandboxIdOf(result: EphemeralVmRecipeResult | undefined): string {
  const id = readUserData(result, 'sandboxId')
  if (!id) {
    throw new EphemeralVmFailureError(ephemeralVmFailure('cloudComputerGone'))
  }
  return id
}

export function projectRootOf(result: EphemeralVmRecipeResult | undefined): string {
  if (!result || !('connection' in result)) {
    throw new EphemeralVmFailureError(ephemeralVmFailure('cloudComputerGone'))
  }
  return result.connection.projectRoot
}

export function logger(onStderr: ((chunk: string) => void) | undefined) {
  const lines: string[] = []
  return {
    write(line: string): void {
      if (lines.at(-1) !== line) {
        lines.push(line)
        onStderr?.(`${line}\n`)
      }
    },
    text: (): string => lines.join('\n')
  }
}

const FAILURE_BY_BOAT_CODE: Record<string, EphemeralVmFailureCode | undefined> = {
  api_key_expired: 'cloudComputerKeyRejected',
  api_key_action_forbidden: 'cloudComputerKeyLimited',
  api_key_sandbox_forbidden: 'cloudComputerKeyLimited',
  machine_class_plan_required: 'cloudComputerSizeNotOnPlan',
  trial_machine_class_not_allowed: 'cloudComputerSizeNotOnPlan',
  limit_reached: 'cloudComputerTooManyOn',
  member_limit_reached: 'cloudComputerTooManyOn',
  rate_limited: 'cloudComputerTooManyStarts',
  trial_compute_limit_reached: 'cloudComputerTrialUsed',
  snapshot_data_expired: 'cloudComputerFilesExpired'
}

export function toFailure(error: unknown): EphemeralVmFailure {
  // The shared messages name Boat, so anyone else's problems are told in their own words.
  if (error instanceof BoatApiError && error.service !== 'Boat') {
    return {
      error: error.message.includes(error.service)
        ? error.message
        : `${error.service}: ${error.message}`
    }
  }
  if (error instanceof BoatApiError) {
    const known = error.code === null ? undefined : FAILURE_BY_BOAT_CODE[error.code]
    if (known) {
      return ephemeralVmFailure(known)
    }
    if (error.status === 401) {
      return ephemeralVmFailure('cloudComputerKeyRejected')
    }
    if (error.status === 503) {
      return ephemeralVmFailure('cloudComputerUnavailable')
    }
    if (error.status === 404) {
      return ephemeralVmFailure('cloudComputerGone')
    }
    if (error.status === 402) {
      return ephemeralVmFailure('cloudComputerBilling')
    }
    if (error.status === null) {
      return ephemeralVmFailure('cloudComputerOffline')
    }
    return { error: `Boat: ${error.message}` }
  }
  if (error instanceof ProjectCopyError) {
    return { error: error.message }
  }
  return ephemeralVmFailureFromError(error)
}

export function startFailure(
  context: EphemeralVmRecipeContext,
  error: unknown,
  stderr: string
): EphemeralVmRecipeStartFailure {
  const cancelled = error instanceof Error && error.name === 'AbortError'
  return {
    ok: false,
    context,
    stdout: '',
    stderr,
    exitCode: null,
    signal: null,
    ...(cancelled ? ephemeralVmFailure('provisionCancelled') : toFailure(error))
  }
}
