import { spawnProcess } from '@ceruden/process-host'
import { app } from 'electron'
import { appImageEphemeralRootOf } from '../../../shared/desktop-distribution/appimage/appimage-ephemeral-root'
import {
  envWithoutNodeChannelFd,
  FD_CLOSING_EXEC_ARGS
} from '../../daemon/launch/daemon-fd-closing-exec'
import { packagedLinuxProviderExecPath } from '../../provider-process/provider-exec-path'
import { envWithoutAppImageRuntime } from '../../pty/shell-startup/appimage-terminal-env'
import {
  argvRequestsBehindFastWindow,
  withoutFastWindowArgs
} from '../serve-launch/serve-mode-argv'

/** An AppImage that opens in the fast window opens the full one when this is set; its AppRun clears it. */
const FULL_WINDOW_ENV = 'CERUDEN_FULL_WINDOW'

// stdin reaches EOF when Electron tears down Node during quit, but Chromium may still hold profile
// files such as the LevelDB and Cookies locks. So, like Electron's relauncher, also wait for this
// process ($1) to die: the helper is its direct child (ceruden-provider-exec execs in place) and is
// reparented only after its last thread exits and its fds are released, whether or not it is reaped.
const EXEC_AFTER_PARENT_DEATH = [
  'read -r _',
  'while IFS= read -r stat < /proc/self/stat; do',
  '  stat=${stat##*) }',
  '  stat=${stat#* }',
  '  [ "${stat%% *}" = "$1" ] || break',
  '  sleep 0.1 2>/dev/null || sleep 1 || break',
  'done',
  'shift',
  'exec "$@" </dev/null'
].join('\n')

/** app.relaunch, except Linux relaunches through a helper of its own. Returns false when nothing was scheduled. */
export function relaunchWithoutNoNewPrivs(requested?: Electron.RelaunchOptions): boolean {
  const options = argvRequestsBehindFastWindow(process.argv) ? asFullApp(requested) : requested
  if (process.platform !== 'linux') {
    return electronRelaunch(options)
  }
  // Electron's relauncher helper sets NO_NEW_PRIVS, which the relaunched Ceruden would pass to its
  // daemon and every terminal, breaking sudo and rootless podman (#66269). It would also rerun a
  // FUSE-mounted AppImage's binary after the mount is torn down, and the AppImage file could not
  // mount again through setuid fusermount under NO_NEW_PRIVS.
  const appImagePath = options?.execPath ? undefined : mountedAppImagePath()
  // Electron runs execPath with no arguments when the caller passes execPath without args.
  const args = options?.args ?? (options?.execPath ? [] : process.argv.slice(1))
  const started = spawnRelaunchHelper(
    [appImagePath ?? options?.execPath ?? process.execPath, ...args],
    appImagePath
      ? { ...envWithoutAppImageRuntime(process.env), [FULL_WINDOW_ENV]: '1' }
      : process.env
  )
  // Falls back when the helper cannot start (dev builds lack ceruden-provider-exec); a mount's own
  // binary would not survive to relaunch.
  return started || (!appImagePath && electronRelaunch(options))
}

function asFullApp(options?: Electron.RelaunchOptions): Electron.RelaunchOptions {
  const args = options?.args ?? (options?.execPath ? [] : process.argv.slice(1))
  return { ...options, args: withoutFastWindowArgs(args) }
}

function electronRelaunch(options?: Electron.RelaunchOptions): boolean {
  // Typed void, but Electron returns false when it cannot start the relauncher.
  const registered: unknown = app.relaunch(options)
  return registered !== false
}

function spawnRelaunchHelper(command: string[], env: NodeJS.ProcessEnv): boolean {
  try {
    // Outermost so the relaunched Ceruden holds no Chromium IPC socket of this process and, for a
    // mounted AppImage, no keepalive pipe that would hold the old mount and its FUSE server.
    const helper = spawnProcess({
      program: packagedLinuxProviderExecPath(),
      args: [
        ...FD_CLOSING_EXEC_ARGS,
        '/bin/sh',
        '-c',
        EXEC_AFTER_PARENT_DEATH,
        'ceruden-relaunch',
        String(process.pid),
        ...command
      ],
      detached: true,
      stdio: ['pipe', 'ignore', 'ignore'],
      env: envWithoutNodeChannelFd(env)
    })
    // An async spawn failure leaves pid undefined, which already reports false.
    helper.once('error', () => {})
    helper.unref()
    return helper.pid !== undefined
  } catch {
    return false
  }
}

// Extract-and-run relaunches its extracted binary, as app.relaunch did: a rerun of the file would
// share the old run's extraction directory, which the old runtime deletes once this process exits.
function mountedAppImagePath(): string | undefined {
  return appImageEphemeralRootOf(process.execPath)?.kind === 'mount'
    ? process.env.APPIMAGE || undefined
    : undefined
}
