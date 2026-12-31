import { randomUUID } from 'node:crypto'
import { chmod, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import {
  CERUDEND_CLI_ENTRY_FILENAME,
  CERUDEND_WINDOWS_CLI_LAUNCHER_FILENAME
} from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import { nodeFileContentsEqual } from '../../../shared/file-content/node-file-content-equality'
import { buildUnixCliLauncher } from '../../cli/launchers/cli-dev-launcher'
import { writeFileAtomically } from '../../filesystem/atomic-file-publication'
import { isBunAotExecutable } from '../../../shared/runtime/bun-compiled-executable'
import {
  isBunCompiledExecutable,
  resolveCerudendInstallRoot,
  resolveUserDataPath
} from '../host-runtime/cerudend-app-paths'

// The native Windows launcher selects server mode when this sibling config exists.
export const CERUDEND_WINDOWS_CLI_LAUNCHER_CONFIG_FILENAME = 'ceruden-launcher.cfg'
const RETIRED_LAUNCHER_SUFFIX = '.retired'

let launcherPath: string | null = null

export function getCerudendCliLauncherPath(): string | null {
  return launcherPath
}

export async function prepareCerudendCliLauncher(): Promise<void> {
  launcherPath = null
  const installRoot = resolveCerudendInstallRoot()
  const entry = join(installRoot, ...CERUDEND_CLI_ENTRY_FILENAME.split('/'))
  const aotRuntime = isBunAotExecutable()
  // Older slots and source-only runs may lack the CLI (AOT binaries compile the CLI internally).
  if (!aotRuntime && !existsSync(entry)) {
    return
  }
  const userDataPath = resolveUserDataPath()
  const binDir = join(userDataPath, 'cli', 'bin')
  if (process.platform === 'win32') {
    launcherPath = await prepareWindowsLauncher(installRoot, entry, userDataPath, binDir)
    return
  }
  const script = buildUnixCliLauncher(
    process.execPath,
    entry,
    userDataPath,
    aotRuntime ? 'bun-aot' : isBunCompiledExecutable() ? 'bun-compiled' : 'node'
  )
  await mkdir(binDir, { recursive: true })
  // Older clients type the Linux desktop `ceruden-ide claude-teams` into server terminals.
  const names =
    process.platform === 'linux' ? ['ceru', 'ceruden', 'ceruden-ide'] : ['ceru', 'ceruden']
  for (const name of names) {
    const path = join(binDir, name)
    const current = await readFile(path, 'utf8').catch(() => null)
    if (current !== script) {
      writeFileAtomically(path, script, { mode: 0o700 })
    }
    await chmod(path, 0o700)
  }
  launcherPath = join(binDir, 'ceruden')
}

export function buildWindowsCliLauncherConfig(
  nodePath: string,
  cliEntryPath: string,
  userDataPath: string,
  runtimeKind: 'node' | 'bun-compiled' | 'bun-aot' = 'node'
): string {
  const runtimeLine =
    runtimeKind === 'bun-aot'
      ? 'runtime=bun-aot\n'
      : runtimeKind === 'bun-compiled'
        ? 'runtime=bun-compiled\n'
        : ''
  return `node=${nodePath}\ncli=${cliEntryPath}\nuser-data=${userDataPath}\n${runtimeLine}`
}

/** Native exe preserves arguments that cmd.exe reparses through batch %*. */
async function prepareWindowsLauncher(
  installRoot: string,
  entry: string,
  userDataPath: string,
  binDir: string
): Promise<string | null> {
  const source = join(installRoot, ...CERUDEND_WINDOWS_CLI_LAUNCHER_FILENAME.split('/'))
  if (!existsSync(source)) {
    return null
  }
  const path = join(binDir, 'ceruden.exe')
  await mkdir(binDir, { recursive: true })
  await removeRetiredLaunchers(binDir)
  const binary = await readFile(source)
  if (!(await nodeFileContentsEqual(path, binary).catch(() => false))) {
    try {
      writeFileAtomically(path, binary)
    } catch {
      // Windows locks running images against overwrite but allows retirement by rename.
      await rename(path, `${path}.${randomUUID()}${RETIRED_LAUNCHER_SUFFIX}`)
      writeFileAtomically(path, binary)
    }
  }
  const configPath = join(binDir, CERUDEND_WINDOWS_CLI_LAUNCHER_CONFIG_FILENAME)
  const config = buildWindowsCliLauncherConfig(
    process.execPath,
    entry,
    userDataPath,
    isBunAotExecutable() ? 'bun-aot' : isBunCompiledExecutable() ? 'bun-compiled' : 'node'
  )
  if ((await readFile(configPath, 'utf8').catch(() => null)) !== config) {
    writeFileAtomically(configPath, config)
  }
  // `ceru` is the public command name; forward it to the native launcher.
  const ceruPath = join(binDir, 'ceru.cmd')
  if ((await readFile(ceruPath, 'utf8').catch(() => null)) !== CERU_CMD_SHIM) {
    await writeFile(ceruPath, CERU_CMD_SHIM)
  }
  return path
}

const CERU_CMD_SHIM = '@echo off\r\n"%~dp0ceruden.exe" %*\r\nexit /b %ERRORLEVEL%\r\n'

async function removeRetiredLaunchers(binDir: string): Promise<void> {
  const names = await readdir(binDir).catch(() => [])
  await Promise.all(
    names
      .filter((name) => name.startsWith('ceruden.exe.') && name.endsWith(RETIRED_LAUNCHER_SUFFIX))
      // Running retired images remain until a later cleanup.
      .map((name) => rm(join(binDir, name), { force: true }).catch(() => {}))
  )
}
