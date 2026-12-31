// In-place WSL moves require the desktop-launched cerudend in the source distro to own the unchanged paths.
import type { CerudendMigrationManifestSource } from '../../../shared/cerudend-migration/cerudend-migration-manifest'
import { isCerudendMigrationLocalWslSource } from '../../../shared/cerudend-migration/cerudend-migration-source-kind'
import { isWslHostCerudendProcess } from '../../wsl/filesystem/wsl-guest-windows-drive-path'
import { CERUDEND_WSL_DISTRO_GUID_ENV } from '../../../shared/remote-runtime/serve-supervisor/cerudend-server-launch-env'

export const CERUDEND_MIGRATION_SOURCE_NOT_THIS_HOST = 'cerudend_migration_source_not_this_host'

export function servesLocalWslMigrationSource(
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): boolean {
  return isWslHostCerudendProcess(env, platform)
}

// E2E hosts stand in for a WSL host's cerudend; a real one is identified by isWslHostCerudendProcess.
export const CERUDEN_E2E_WSL_MOVE_DESTINATION_ENV = 'CERUDEN_E2E_WSL_MOVE_DESTINATION'

/**
 * Whether this host is a WSL move's destination: it installs moved panes' terminal history and
 * serves their stored scrollback. Every other host keeps that wire surface off.
 */
export function servesWslMovedPaneHistory(env: NodeJS.ProcessEnv = process.env): boolean {
  return isWslHostCerudendProcess(env) || env[CERUDEN_E2E_WSL_MOVE_DESTINATION_ENV] === '1'
}

export function assertCerudendMigrationSourceServedHere(
  source: CerudendMigrationManifestSource,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform
): void {
  if (!isCerudendMigrationLocalWslSource(source)) {
    return
  }
  // WSL distro names and their UNC forms are case-insensitive.
  const distro = env.WSL_DISTRO_NAME?.trim().toLowerCase()
  if (!servesLocalWslMigrationSource(env, platform) || distro !== source.distro.toLowerCase()) {
    throw new Error(CERUDEND_MIGRATION_SOURCE_NOT_THIS_HOST)
  }
  // Re-registering a distro reuses its name, not its files; require its registry ID when supplied.
  const guid = env[CERUDEND_WSL_DISTRO_GUID_ENV]?.trim().toLowerCase()
  if (source.distroGuid !== undefined && guid !== source.distroGuid.toLowerCase()) {
    throw new Error(CERUDEND_MIGRATION_SOURCE_NOT_THIS_HOST)
  }
}
