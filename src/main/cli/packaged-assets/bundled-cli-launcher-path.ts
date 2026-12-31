import { join } from 'node:path'

// Bundled launcher file on Linux, and the command registered inside WSL; elsewhere users type `ceru`.
export const LINUX_CLI_COMMAND_NAME = 'ceruden-ide'

// Keep path-only callers independent of cli-installer's Electron dependency.
export function getBundledLauncherPath(
  platform: NodeJS.Platform,
  resourcesPath: string
): string | null {
  if (platform === 'darwin') {
    return join(resourcesPath, 'bin', 'ceruden')
  }
  if (platform === 'linux') {
    return join(resourcesPath, 'bin', LINUX_CLI_COMMAND_NAME)
  }
  if (platform === 'win32') {
    return join(resourcesPath, 'bin', 'ceruden.exe')
  }
  return null
}
