import type {
  CerudenHooks,
  RepoHookSettings,
  SetupRunPolicy
} from '../../workspace-setup/ceruden-yaml-hook-types'
import type { SetupConfig } from '../../workspace-setup/hooks/ceruden-hook-setup-config'
export type GroupHookCheckResult = {
  status?: 'ok' | 'error'
  hasHooks: boolean
  hooks: CerudenHooks | null
  mayNeedUpdate: boolean
  unavailable?: 'wsl-distro-stopped' | 'wsl-distro-unverifiable'
  hookSettings?: RepoHookSettings
  setupRunPolicy: SetupRunPolicy
  setupConfig: SetupConfig | null
}
