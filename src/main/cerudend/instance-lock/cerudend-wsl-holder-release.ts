/**
 * Lets a WSL distro stop once its cerudend idle-stops with nothing left to keep (R40). The desktop's
 * holder keeps the distro up; it reads this request and ends after cerudend's pid exits.
 */
import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { CERUDEND_WSL_HOLDER_RELEASE_FILENAME } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-idle-exit'
import { writeSecureFile } from '../../../shared/secure-storage/secure-file'
import { CERUDEND_WSL_HOST_ENV } from '../../../shared/remote-runtime/serve-supervisor/cerudend-server-launch-env'
import type { CerudendDaemonRetirement } from '../daemon/cerudend-daemon-retirement'

export function cerudendWslHolderReleasePath(userDataPath: string): string {
  return join(userDataPath, CERUDEND_WSL_HOLDER_RELEASE_FILENAME)
}

/**
 * Only a WSL-host launch has a holder, and only a daemon that proved itself empty and left shows
 * no terminal would die with the distro. Why the launch marker: a setsid'd cerudend may lack WSL_DISTRO_NAME.
 */
export function idleStopMayReleaseWslHolder(
  env: NodeJS.ProcessEnv,
  daemon: CerudendDaemonRetirement
): boolean {
  return env[CERUDEND_WSL_HOST_ENV] === '1' && daemon.retirement === 'retired'
}

export function requestCerudendWslHolderRelease(userDataPath: string, pid = process.pid): void {
  writeSecureFile(cerudendWslHolderReleasePath(userDataPath), `${pid}\n`)
}

/**
 * A starting cerudend may be given work, so any earlier request no longer stands. WSL-host launches
 * only; never throws, so a locked or unwritable data root cannot fail a start or a stop.
 */
export function withdrawCerudendWslHolderRelease(
  userDataPath: string,
  env: NodeJS.ProcessEnv = process.env
): void {
  if (env[CERUDEND_WSL_HOST_ENV] !== '1') {
    return
  }
  try {
    rmSync(cerudendWslHolderReleasePath(userDataPath), { force: true })
  } catch (error) {
    console.error('[cerudend] could not withdraw the WSL holder release request:', error)
  }
}
