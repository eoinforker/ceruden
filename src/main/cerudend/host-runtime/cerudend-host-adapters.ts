import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import process from 'node:process'
import { CERUDEND_CLI_PACKAGE_FILENAME } from '../../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import {
  setAppEnvironment,
  type AppEnvironment
} from '../../../shared/app-lifecycle/app-environment'
import { createNodeServiceEnvironment } from '../../backend/node-service-environment'
import { setSecretStore } from '../../../shared/secure-storage/secret-store'
import { resolveCerudendInstallRoot, resolveCerudendPath } from './cerudend-app-paths'
import { getCerudendCliLauncherPath } from '../serve-startup/cerudend-cli-launcher'
import {
  createCerudendSecretStore,
  type CerudendSecretStore
} from '../credentials/cerudend-secret-store'
import { setSpeechServiceFactories } from '../../speech/speech-runtime-service'
import { cerudendSpeechServiceFactories } from './cerudend-speech-services'
import { enableOsTrustForCerudenRequests } from '../../network/node-system-ca'

let quitRegisteredHandlers = (): void => {}

export function runCerudendQuitHandlers(): void {
  quitRegisteredHandlers()
}

function createNodeAppEnvironment(): AppEnvironment {
  const host = createNodeServiceEnvironment({
    getPath: resolveCerudendPath,
    getAppPath: () => resolveCerudendInstallRoot(),
    getVersion: () => process.env.CERUDEN_VERSION ?? '0.0.0-cerudend',
    isPackaged: () => true,
    getCliLauncherPath: getCerudendCliLauncherPath
  })
  quitRegisteredHandlers = host.runQuitHandlers
  return host.environment
}

let cerudendSecretStore: CerudendSecretStore | null = null

export async function prepareCerudendSecretStore(
  keyDir: string,
  userDataPath: string
): Promise<boolean> {
  if (!cerudendSecretStore) {
    throw new Error(
      'cerudend_secret_store_not_installed — call installCerudendHostAdapters() first'
    )
  }
  return cerudendSecretStore.prepare({ keyDir, userDataPath })
}

/** Stamp the bundle’s own release so inherited desktop versions cannot misidentify this server. */
export function stampCerudendAppVersion(
  installRoot: () => string = resolveCerudendInstallRoot
): void {
  let version: unknown
  try {
    const path = join(installRoot(), ...CERUDEND_CLI_PACKAGE_FILENAME.split('/'))
    const parsed: unknown = JSON.parse(readFileSync(path, 'utf8'))
    version = parsed && typeof parsed === 'object' && 'version' in parsed ? parsed.version : null
  } catch {
    return
  }
  if (typeof version === 'string' && version.length > 0) {
    process.env.CERUDEN_APP_VERSION = version
  }
}

export function installCerudendHostAdapters(): void {
  enableOsTrustForCerudenRequests()
  stampCerudendAppVersion()
  setAppEnvironment(createNodeAppEnvironment())
  cerudendSecretStore = createCerudendSecretStore()
  setSecretStore(cerudendSecretStore)
  setSpeechServiceFactories(cerudendSpeechServiceFactories)
}
