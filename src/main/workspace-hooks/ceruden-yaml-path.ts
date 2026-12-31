import { join } from 'node:path'
import { windowsFsPath } from '../wsl/filesystem/wsl-unc-drive-fs-path'

export function cerudenYamlPath(repoPath: string): string {
  return windowsFsPath(join(repoPath, 'ceruden.yaml'))
}
