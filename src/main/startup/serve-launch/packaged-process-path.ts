import { homedir } from 'node:os'
import { join } from 'node:path'
import { getVersionManagerBinPaths } from '../../codex-cli/command'
import { isWindowsAppendOnlySeedDir } from '../../../shared/shell/command-resolution/windows-append-only-seed-dirs'

function getProcessPathDelimiter(): string {
  return process.platform === 'win32' ? ';' : ':'
}

function resolvePackagedHome(): string {
  try {
    return homedir()
  } catch (error) {
    // Unmapped uids with no HOME make homedir() throw; keep seeding system dirs.
    console.warn('[startup] Could not resolve the home directory:', error)
    return ''
  }
}

/** Seeds standard tool and version-manager directories into PATH for packaged GUI/headless launches. */
export function seedPackagedProcessPath(isPackaged: boolean, hasMacPorts = false): void {
  if (!isPackaged) {
    return
  }

  const home = resolvePackagedHome()
  // #23214: desktop-launched AppImages can lack HOME, so spawned CLIs like gh miss their config.
  if (process.platform !== 'win32' && !process.env.HOME && home) {
    process.env.HOME = home
  }
  // #18234: append generic user bins; prepending ~/.local/bin made a gh/mise wrapper recursively shadow system gh. Shell hydration owns user ordering.
  const isGenericUserBinDir = (path: string): boolean =>
    process.platform !== 'win32' &&
    home !== '' &&
    (path === join(home, 'bin') || path === join(home, '.local/bin'))
  const appendPaths: string[] = []
  // Version-manager shims must lead to preserve the selected runtime.
  const prependPaths: string[] = []

  if (process.platform !== 'win32') {
    appendPaths.push('/opt/homebrew/bin', '/opt/homebrew/sbin', '/usr/local/bin', '/usr/local/sbin')

    if (process.platform === 'linux') {
      // Avoid phantom snap/Linuxbrew paths on non-Linux hosts.
      appendPaths.push('/snap/bin', '/home/linuxbrew/.linuxbrew/bin')
    }

    // A launch with no inherited PATH otherwise cannot reach package-manager CLIs (#23214).
    appendPaths.push('/nix/var/nix/profiles/default/bin', '/usr/bin', '/bin')

    if (home) {
      appendPaths.push(
        join(home, 'bin'),
        join(home, '.local/bin'),
        join(home, '.nix-profile/bin'),
        // GUI PATH omits agent-specific install directories (#829).
        join(home, '.opencode/bin'),
        join(home, '.vite-plus/bin'),
        join(home, '.grok/bin'),
        join(home, '.minimax-code/bin')
      )
    }

    if (process.platform === 'darwin' && hasMacPorts) {
      // MacPorts is rare, so gate on default-prefix `port`; last so it only fills gaps, never re-ranks seeded dirs.
      appendPaths.push('/opt/local/bin', '/opt/local/sbin')
    }
  }

  // env-node shebangs require runtime shims; exclude generic user bins so arbitrary wrappers cannot shadow system tools.
  // An empty home would seed cwd-relative entries like `.volta/bin`.
  for (const path of home ? getVersionManagerBinPaths({ homePath: home }) : []) {
    if (isWindowsAppendOnlySeedDir(path, home)) {
      appendPaths.push(path)
    } else if (!isGenericUserBinDir(path)) {
      prependPaths.push(path)
    }
  }

  const pathKey = process.platform === 'win32' && process.env.Path !== undefined ? 'Path' : 'PATH'
  const currentPath = process.env[pathKey] ?? ''
  const pathDelimiter = getProcessPathDelimiter()
  const currentSegments = currentPath.split(pathDelimiter).filter(Boolean)
  const existing = new Set(currentSegments)
  const prepend = prependPaths.filter((path) => !existing.has(path))
  const append = appendPaths.filter((path) => !existing.has(path) && !prepend.includes(path))

  if (prepend.length > 0 || append.length > 0) {
    process.env[pathKey] = [...prepend, ...currentSegments, ...append].join(pathDelimiter)
  }
}
