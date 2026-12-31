/** Read hourly-build keyring keys for one-time file migration without modifying the keyring. */
import { runProcess } from '@ceruden/process-host'
import type { ProcessResult, ProcessSpec } from '@ceruden/process-host/process-spec'

const SERVICE = 'ceruden-headless-secret-store'
// Locked keychains must not hang startup.
const KEYRING_TIMEOUT_MS = 5_000

export type CerudendLegacyKeyLookup = { key: string } | { failure: string }
export type CerudendLegacyKeyringReader = (account: string) => Promise<CerudendLegacyKeyLookup>

function lookupArgv(platform: NodeJS.Platform, env: NodeJS.ProcessEnv): [string, string[]] | null {
  if (platform === 'darwin') {
    return ['/usr/bin/security', ['find-generic-password', '-s', SERVICE, '-w', '-a']]
  }
  // Without a session bus, D-Bus autolaunch can hang or start unwanted daemons.
  return platform === 'linux' && env.DBUS_SESSION_BUS_ADDRESS
    ? ['secret-tool', ['lookup', 'service', SERVICE, 'account']]
    : null
}

export function resolveCerudendLegacyKeyringReader(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  runner: (spec: ProcessSpec) => Promise<ProcessResult> = runProcess
): CerudendLegacyKeyringReader | null {
  const argv = lookupArgv(platform, env)
  if (!argv) {
    return null
  }
  const [program, args] = argv
  return async (account) => {
    try {
      const result = await runner({
        program,
        args: [...args, account],
        timeoutMs: KEYRING_TIMEOUT_MS,
        maxOutputBytes: 4096
      })
      const key = result.code === 0 && !result.timedOut ? result.stdout.trim() : ''
      if (key) {
        return { key }
      }
      return {
        failure: result.timedOut
          ? `timed out after ${KEYRING_TIMEOUT_MS / 1000}s`
          : `exited ${result.code}`
      }
    } catch (error) {
      return {
        failure: error instanceof Error ? error.message : String(error)
      }
    }
  }
}
