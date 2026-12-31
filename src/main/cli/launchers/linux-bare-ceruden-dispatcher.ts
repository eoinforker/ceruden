import { randomUUID } from 'node:crypto'
import { constants, existsSync } from 'node:fs'
import { copyFile, link, lstat, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import {
  hasAppImagePathEnvironment,
  openAppImageRuntimeIdentity
} from '../../updater/linux-package/appimage-runtime-identity'
import {
  ensureAppImageExtractedRoot,
  resolveAppImageCacheRootPath,
  resolveLegacyAppImageNamespacePath
} from '../appimage/appimage-extracted-root'
import { pruneAppImageExtractedRoots } from '../appimage/appimage-extraction-pruning'
import { resolveGenerationStableLauncherPath } from '../appimage/appimage-generation-stable-launcher'
import { withAppImageRegistrationLock } from '../appimage/appimage-registration-lock'
import { getBundledLauncherPath } from '../packaged-assets/bundled-cli-launcher-path'
import { quotePosixShellDoubleQuotedApostrophe } from '../../../shared/shell/launch/shell-argument-quoting'

// Only marked dispatchers may be replaced; user-owned commands must survive repeat starts.
const DISPATCHER_MARKER = '# ceruden-serve-bare-ceruden-dispatcher'

export type LinuxBareCerudenDispatcherOptions = {
  /** Packaged app resources root; the bundled `ceruden-ide` launcher lives under it. */
  resourcesPath: string
  homePath?: string
  /** Trusted caller override; production requires the complete AppImage runtime identity. */
  appImagePath?: string | null
  /** Test seam — defaults to $XDG_CACHE_HOME/ceruden/appimage. */
  appImageCacheRootPath?: string
  /** Test seam — defaults to running the AppImage's own `--appimage-extract`. */
  appImageExtractRunner?: (appImagePath: string, cwd: string) => Promise<void>
  /** Absolute time (ms) by which AppImage extraction and its lock wait must finish. */
  appImageDeadlineAt?: number
}

export type LinuxBareCerudenDispatcherState =
  | 'installed'
  | 'skipped-foreign'
  | 'skipped-launcher-missing'

export type LinuxBareCerudenDispatcherResult = {
  state: LinuxBareCerudenDispatcherState
  dispatcherPath: string
  target: string | null
}

// Team launchers invoke bare `ceruden`, and a login shell can drop Ceruden's PATH entry ahead of it.
// A regular file avoids the installer's legacy-symlink cleanup.
export async function installLinuxBareCerudenDispatcher(
  options: LinuxBareCerudenDispatcherOptions
): Promise<LinuxBareCerudenDispatcherResult> {
  const dispatcherPath = join(options.homePath ?? homedir(), '.local', 'bin', 'ceruden')
  if (existsSync(dispatcherPath) && !(await isOwnedDispatcher(dispatcherPath))) {
    return { state: 'skipped-foreign', dispatcherPath, target: null }
  }

  const launcher = await resolveStableLauncherPath(options)
  if (!launcher) {
    return { state: 'skipped-launcher-missing', dispatcherPath, target: null }
  }

  const installed = await publishDispatcher(
    dispatcherPath,
    insertDispatcherMarker(buildBareCerudenDispatcherScript(launcher))
  )
  return installed
    ? { state: 'installed', dispatcherPath, target: launcher }
    : { state: 'skipped-foreign', dispatcherPath, target: null }
}

export function buildBareCerudenCliScript(launcherPath: string): string {
  return `#!/usr/bin/env bash\nexec ${quotePosixShellDoubleQuotedApostrophe(launcherPath)} "$@"\n`
}

/**
 * Ceruden's own children reach this app's CLI, or a clear error once it is gone, never another
 * `ceruden`. Anyone else gets the next real `ceruden` on PATH first.
 */
export function buildBareCerudenDispatcherScript(launcherPath: string): string {
  return [
    '#!/usr/bin/env bash',
    `launcher=${quotePosixShellDoubleQuotedApostrophe(launcherPath)}`,
    'gone() {',
    `  printf 'ceruden: Ceruden is no longer installed at %s. Remove %s to stop this message.\\n' "$launcher" "\${BASH_SOURCE[0]}" >&2`,
    '  exit 127',
    '}',
    // An agent's `ceruden …` must never run some other program of that name, even once Ceruden is gone.
    'if [ -n "${CERUDEN_CLI_BIN_DIR-}${CERUDEN_PANE_KEY-}${CERUDEN_USER_DATA_PATH-}" ]; then',
    '  [ -x "$launcher" ] && exec "$launcher" "$@"',
    '  gone',
    'fi',
    // Skip every Ceruden dispatcher, not just this one, so none can hand the call back to Ceruden;
    // the real target runs with nothing added to its environment. Relative entries depend on the
    // caller's folder, so only absolute ones count.
    'IFS=: read -r -a path_dirs <<< "${PATH-}"',
    'for dir in "${path_dirs[@]}"; do',
    '  case "$dir" in /*) ;; *) continue ;; esac',
    '  candidate="$dir/ceruden"',
    '  if [ -f "$candidate" ] && [ -x "$candidate" ] && ! [ "$candidate" -ef "${BASH_SOURCE[0]}" ]; then',
    '    marker=""',
    '    { IFS= read -r _ && IFS= read -r marker; } < "$candidate" 2>/dev/null',
    `    if [ "$marker" != ${quotePosixShellDoubleQuotedApostrophe(DISPATCHER_MARKER)} ]; then`,
    '      exec "$candidate" "$@"',
    '    fi',
    '  fi',
    'done',
    '[ -x "$launcher" ] && exec "$launcher" "$@"',
    'gone',
    ''
  ].join('\n')
}

/** Removes only Ceruden's own dispatcher; a user's `ceruden` at that path is left alone. */
export async function removeLinuxBareCerudenDispatcher(homePath = homedir()): Promise<boolean> {
  const dispatcherPath = join(homePath, '.local', 'bin', 'ceruden')
  if (!(await isOwnedDispatcher(dispatcherPath))) {
    return false
  }
  const displacedPath = join(
    dirname(dispatcherPath),
    `.ceruden-removed-dispatcher-${process.pid}-${randomUUID()}`
  )
  try {
    await rename(dispatcherPath, displacedPath)
  } catch (error) {
    if (hasErrorCode(error, 'ENOENT')) {
      return false
    }
    throw error
  }
  if (await isOwnedDispatcher(displacedPath)) {
    await unlink(displacedPath)
    return true
  }
  // A foreign command replaced it between the check and the rename; put that one back.
  await restoreDisplacedDispatcher(displacedPath, dispatcherPath)
  return false
}

// AppImage resources live on an ephemeral FUSE mount; dispatch through a persistent copy.
async function resolveStableLauncherPath(
  options: LinuxBareCerudenDispatcherOptions
): Promise<string | null> {
  const hasExplicitAppImagePath = Object.hasOwn(options, 'appImagePath')
  const runtimeIdentity = hasExplicitAppImagePath
    ? null
    : openAppImageRuntimeIdentity({ resourcesPath: options.resourcesPath })
  if (!hasExplicitAppImagePath && hasAppImagePathEnvironment() && !runtimeIdentity) {
    return null
  }
  try {
    const appImagePath = hasExplicitAppImagePath
      ? (options.appImagePath ?? null)
      : (runtimeIdentity?.appImagePath ?? null)
    if (appImagePath) {
      const extractionOptions = {
        appImagePath,
        ...(runtimeIdentity ? { appImageDescriptor: runtimeIdentity.descriptor } : {}),
        cacheRootPath: options.appImageCacheRootPath,
        runExtract: options.appImageExtractRunner,
        deadlineAt: options.appImageDeadlineAt
      }
      const stableLauncherPath = await withAppImageRegistrationLock(
        resolveAppImageCacheRootPath(extractionOptions),
        async () => {
          const extractedRoot = await ensureAppImageExtractedRoot(extractionOptions)
          if (extractedRoot) {
            await pruneAppImageExtractedRoots(
              extractedRoot.rootPath,
              resolveLegacyAppImageNamespacePath(extractionOptions)
            )
          }
          return extractedRoot?.stableLauncherPath ?? null
        },
        { deadlineAt: options.appImageDeadlineAt }
      )
      return runtimeIdentity && !runtimeIdentity.descriptor.matchesCurrentStats()
        ? null
        : stableLauncherPath
    }
    const stableLauncher = resolveGenerationStableLauncherPath(options.resourcesPath)
    if (stableLauncher) {
      return stableLauncher
    }
    const launcher = getBundledLauncherPath('linux', options.resourcesPath)
    // Path resolution does not check existence; do not publish a broken dispatcher.
    return launcher && existsSync(launcher) ? launcher : null
  } finally {
    runtimeIdentity?.descriptor.close()
  }
}

function insertDispatcherMarker(script: string): string {
  return script.replace('\n', `\n${DISPATCHER_MARKER}\n`)
}

async function isOwnedDispatcher(dispatcherPath: string): Promise<boolean> {
  try {
    return (
      (await lstat(dispatcherPath)).isFile() &&
      (await readFile(dispatcherPath, 'utf8')).split('\n')[1] === DISPATCHER_MARKER
    )
  } catch {
    return false
  }
}

async function publishDispatcher(dispatcherPath: string, content: string): Promise<boolean> {
  const directoryPath = dirname(dispatcherPath)
  const temporaryPath = join(directoryPath, `.ceruden-dispatcher-${process.pid}-${randomUUID()}`)
  await mkdir(directoryPath, { recursive: true })
  await writeFile(temporaryPath, content, { encoding: 'utf8', flag: 'wx', mode: 0o755 })
  try {
    if (await publishIfVacant(temporaryPath, dispatcherPath)) {
      return true
    }

    const displacedPath = join(
      directoryPath,
      `.ceruden-preserved-dispatcher-${process.pid}-${randomUUID()}`
    )
    try {
      await rename(dispatcherPath, displacedPath)
    } catch (error) {
      if (!hasErrorCode(error, 'ENOENT')) {
        throw error
      }
      return await publishIfVacant(temporaryPath, dispatcherPath)
    }

    if (!(await isOwnedDispatcher(displacedPath))) {
      await restoreDisplacedDispatcher(displacedPath, dispatcherPath)
      return false
    }

    try {
      if (
        (await publishIfVacant(temporaryPath, dispatcherPath)) ||
        (await isExactExecutableDispatcher(dispatcherPath, content))
      ) {
        await unlink(displacedPath)
        return true
      }
      // A concurrently published foreign command owns the public path now.
      await unlink(displacedPath)
      return false
    } catch (error) {
      await restoreDisplacedDispatcher(displacedPath, dispatcherPath)
      throw error
    }
  } finally {
    await unlink(temporaryPath).catch(() => {})
  }
}

async function publishIfVacant(sourcePath: string, destinationPath: string): Promise<boolean> {
  try {
    await link(sourcePath, destinationPath)
    return true
  } catch (error) {
    if (hasErrorCode(error, 'EEXIST')) {
      return false
    }
  }
  try {
    await copyFile(sourcePath, destinationPath, constants.COPYFILE_EXCL)
    return true
  } catch (error) {
    if (hasErrorCode(error, 'EEXIST')) {
      return false
    }
    throw error
  }
}

async function restoreDisplacedDispatcher(
  displacedPath: string,
  dispatcherPath: string
): Promise<void> {
  if (await publishIfVacant(displacedPath, dispatcherPath)) {
    await unlink(displacedPath)
  }
}

async function isExactExecutableDispatcher(
  dispatcherPath: string,
  content: string
): Promise<boolean> {
  try {
    const [actual, metadata] = await Promise.all([
      readFile(dispatcherPath, 'utf8'),
      lstat(dispatcherPath)
    ])
    return metadata.isFile() && (metadata.mode & 0o111) !== 0 && actual === content
  } catch {
    return false
  }
}

function hasErrorCode(error: unknown, code: string): boolean {
  return error instanceof Error && 'code' in error && error.code === code
}
