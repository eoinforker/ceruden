import process from 'node:process'
import { startBackendCore } from '../../backend/core-runtime'
import { resolveUserDataPath } from './cerudend-app-paths'
import { prepareCerudendCliLauncher } from '../serve-startup/cerudend-cli-launcher'
import { installCerudendHostAdapters, runCerudendQuitHandlers } from './cerudend-host-adapters'
import { prepareCerudendSecretStoreAndMigrate } from '../credentials/cerudend-secret-store-startup'
import type { CerudendHandle, CerudendOptions } from '../serve-startup/cerudend-start-contract'
import { stampRuntimeSourceEnv } from '../../../shared/remote-runtime/host-catalog/runtime-source-env'
import { CERUDEN_SERVE_SUPERVISED_ENV } from '../../../shared/remote-runtime/serve-supervisor/serve-supervised-terminal-durability'
import { trackManagedProviderRelayOwnership } from '../../provider-relay/provider-relay-ownership'

/** Resolve after transport readiness publishes the desktop-compatible serve payload. */
export async function startCerudend(options: CerudendOptions = {}): Promise<CerudendHandle> {
  installCerudendHostAdapters()
  trackManagedProviderRelayOwnership()
  // Worker-row writers read the boot id synchronously; prime it before any worker starts.
  void import('../../system/system-boot').then(({ readSystemBootId }) => readSystemBootId())
  // Inherited terminal identity must not fence cerudend’s CLI children to the launching desktop.
  stampRuntimeSourceEnv(process.env, null)
  const userDataPath = resolveUserDataPath()
  // Override inherited data roots so CLI-shared Codex homes resolve on this host.
  process.env.CERUDEN_USER_DATA_PATH = userDataPath
  return startBackendCore({
    userDataPath,
    supervised: process.env[CERUDEN_SERVE_SUPERVISED_ENV] === '1',
    options,
    prepareCliLauncher: prepareCerudendCliLauncher,
    prepareSecrets: prepareCerudendSecretStoreAndMigrate,
    runQuitHandlers: runCerudendQuitHandlers
  })
}
