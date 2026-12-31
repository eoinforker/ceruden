import { delimiter, dirname, isAbsolute, join, relative } from 'node:path'
import { RuntimeClientError } from '../connection/types'
import { resolveLaunchUserDataPath } from '../profile/launch-user-data-path'
import { appImageEphemeralRootOf } from '../../../shared/desktop-distribution/appimage/appimage-ephemeral-root'
import { isRunnableCommand } from '../../../shared/shell/command-resolution/cli-fs-reads'

/** A remote server’s Node-based CLI cannot start a local app server. */
export function canStartCerudenServer(env: NodeJS.ProcessEnv): boolean {
  const override = env.CERUDEN_APP_EXECUTABLE
  return (
    (typeof override === 'string' && override.trim().length > 0) || env.ELECTRON_RUN_AS_NODE === '1'
  )
}

/** The command the installed app puts on PATH, on every platform. */
const APP_CLI_NAME = 'ceru'

const NOT_AN_APP_CLI =
  "This `ceru` command isn't running from an installed Ceruden app. On a host Ceruden reaches over SSH, it belongs to that connection's server and can't start one of its own."

export function serverOnlyServeMessage(): string {
  return `${NOT_AN_APP_CLI} Install the Ceruden app on this machine and run \`${APP_CLI_NAME} serve\` from a plain login shell, or set CERUDEN_APP_EXECUTABLE to the Ceruden app executable.`
}

function serverOnlyServiceInstallMessage(): string {
  const name = APP_CLI_NAME
  return `Could not find the installed Ceruden app's \`${name}\` command on PATH. ${NOT_AN_APP_CLI} Install the Ceruden app on this machine, then run \`${name} serve service install\` from a plain login shell so the service uses the app's own profile, or pass --command <absolute path to the app's ${name}>.`
}

function isVersionScopedDir(dir: string, userData: string): boolean {
  const inside = relative(userData, dir)
  return (
    inside === '' ||
    (!inside.startsWith('..') && !isAbsolute(inside)) ||
    dir.includes('cerudend-artifacts') ||
    appImageEphemeralRootOf(dir) !== null
  )
}

/** PATH for a persisted service: entries tied to one Ceruden version or AppImage launch are gone by its next start. */
export function resolveServicePath(env: NodeJS.ProcessEnv): string {
  const userData = resolveLaunchUserDataPath(env)
  const durable = (env.PATH ?? '')
    .split(delimiter)
    .filter((dir) => isAbsolute(dir) && !isVersionScopedDir(dir, userData))
  return durable.length > 0 ? durable.join(delimiter) : '/usr/bin:/bin'
}

/** The stable launcher on PATH: a version-specific executable would vanish with the next update. */
export function resolveServiceCommand(
  explicit: string | null,
  deps: { platform: NodeJS.Platform; env: NodeJS.ProcessEnv }
): string {
  const isExecutable = (path: string): boolean => isRunnableCommand(deps.platform, path)
  const userData = resolveLaunchUserDataPath(deps.env)
  if (explicit) {
    if (!isAbsolute(explicit) || !isExecutable(explicit)) {
      throw new RuntimeClientError(
        'invalid_argument',
        `--command must be an absolute path to an executable file: ${explicit}`
      )
    }
    if (isVersionScopedDir(dirname(explicit), userData)) {
      throw new RuntimeClientError(
        'invalid_argument',
        `--command points at a launcher tied to one Ceruden version, which the next update replaces: ${explicit}. Pass the installed Ceruden app's \`${APP_CLI_NAME}\` instead.`
      )
    }
    return explicit
  }
  const name = APP_CLI_NAME
  for (const dir of (deps.env.PATH ?? '').split(delimiter).filter(isAbsolute)) {
    // Profile and AppImage launchers point at files that disappear with an update.
    if (!isVersionScopedDir(dir, userData) && isExecutable(join(dir, name))) {
      return join(dir, name)
    }
  }
  throw new RuntimeClientError(
    'cli_not_found',
    canStartCerudenServer(deps.env)
      ? `Could not find the \`${name}\` command on PATH. Install it from Ceruden Settings, or pass --command <absolute path>.`
      : serverOnlyServiceInstallMessage()
  )
}
