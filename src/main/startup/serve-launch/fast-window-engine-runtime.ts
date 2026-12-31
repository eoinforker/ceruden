import { access, readFile } from 'node:fs/promises'
import { Socket } from 'node:net'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import process from 'node:process'
import { setAppEnvironment } from '../../../shared/app-lifecycle/app-environment'
import { SINGLE_INSTANCE_ALREADY_RUNNING_EXIT_CODE } from '../../../shared/app-lifecycle/launch/single-instance-exit-code'
import {
  ONBOARDING_FINAL_STEP,
  ONBOARDING_FLOW_VERSION
} from '../../../shared/onboarding/onboarding-defaults'
import { stampRuntimeSourceEnv } from '../../../shared/remote-runtime/host-catalog/runtime-source-env'
import { setSecretStore } from '../../../shared/secure-storage/secret-store'
import { startBackendCore } from '../../backend/core-runtime'
import { createNodeServiceEnvironment } from '../../backend/node-service-environment'
import { prepareCerudendSecretStoreAndMigrate } from '../../cerudend/credentials/cerudend-secret-store-startup'
import { createCerudendSecretStore } from '../../cerudend/credentials/cerudend-secret-store'
import {
  installCerudendShutdownSignals,
  type CerudendShutdownTrigger
} from '../../cerudend/host-lifecycle/cerudend-lifecycle'
import { installCerudendProcessErrorGuards } from '../../cerudend/host-lifecycle/cerudend-process-error-guards'
import { stopCerudendAfterStartup } from '../../cerudend/host-lifecycle/cerudend-stop-after-startup'
import { resolveCerudendPath } from '../../cerudend/host-runtime/cerudend-app-paths'
import { cerudendSpeechServiceFactories } from '../../cerudend/host-runtime/cerudend-speech-services'
import { enableOsTrustForCerudenRequests } from '../../network/node-system-ca'
import type { Store } from '../../persistence/loading-store/store'
import { trackManagedProviderRelayOwnership } from '../../provider-relay/provider-relay-ownership'
import { reserveServeStdoutForReadiness } from '../../server/serve-stdout-boundary'
import { setSpeechServiceFactories } from '../../speech/speech-runtime-service'
import { resolveMainBundleDir } from '../../worker-threads/worker-thread-entry-path'
import { prepareFirstRunEducationState } from '../profile-startup/onboarding-settlement'
import { watchFastWindowHandover, type FastWindowHandoverWatcher } from './fast-window-handover'
import { seedPackagedProcessPath } from './packaged-process-path'
import { trimHeapAfterStart } from './trim-heap-when-quiet'

const IS_STARTER_WORKSPACE = /[\\/](Ceruden )?Home( \d+)?$/

function resolveDesktopUserDataPath(): string {
  const fromPathEnv = process.env.CERUDEN_USER_DATA_PATH?.trim()
  if (fromPathEnv) {
    return fromPathEnv
  }
  const fromDataEnv = process.env.CERUDEN_USER_DATA?.trim()
  if (fromDataEnv) {
    return fromDataEnv
  }
  if (process.platform === 'darwin') {
    return join(homedir(), 'Library', 'Application Support', 'ceruden')
  }
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA?.trim() || join(homedir(), 'AppData', 'Roaming')
    return join(appData, 'ceruden')
  }
  const configHome = process.env.XDG_CONFIG_HOME?.trim() || join(homedir(), '.config')
  return join(configHome, 'ceruden')
}

async function resolveAppLayout(): Promise<{
  isPackaged: boolean
  appPath: string
  version: string
}> {
  const bundleDir = resolveMainBundleDir(__dirname)
  const isPackaged =
    typeof process.resourcesPath === 'string' &&
    process.resourcesPath.length > 0 &&
    /[\\/]app\.asar(?:[\\/]|$)/.test(resolve(bundleDir))
  const appPath = isPackaged ? join(process.resourcesPath, 'app.asar') : resolve(bundleDir, '../..')
  let version = process.env.CERUDEN_APP_VERSION ?? '0.0.0-headless'
  try {
    const parsed: unknown = JSON.parse(await readFile(join(appPath, 'package.json'), 'utf8'))
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      'version' in parsed &&
      typeof parsed.version === 'string' &&
      parsed.version.length > 0
    ) {
      version = parsed.version
    }
  } catch {
    // Fallback to env/default version if package.json cannot be read.
  }
  return { isPackaged, appPath, version }
}

function ownerPipe(): NodeJS.ReadableStream {
  // On Windows Electron/Node stdin can resolve to a closed stand-in unless read via raw fd 0 socket.
  return process.platform === 'win32'
    ? new Socket({ fd: 0, readable: true, writable: false })
    : process.stdin
}

function markFastWindowSetupComplete(store: Store | null): void {
  if (!store || store.getOnboarding().closedAt) {
    return
  }
  if (
    store.getRepos().some(({ kind, path }) => kind !== 'folder' || !IS_STARTER_WORKSPACE.test(path))
  ) {
    store.updateOnboarding({
      flowVersion: ONBOARDING_FLOW_VERSION,
      closedAt: Date.now(),
      outcome: 'completed',
      lastCompletedStep: ONBOARDING_FINAL_STEP
    })
  }
}

export async function runFastWindowHeadlessEngine(): Promise<void> {
  // Desktop fast-window engine skips the remote-server watchdog isolate (~15 MB + 1s timer).
  process.env.CERUDEN_CERUDEND_EVENT_LOOP_WATCHDOG ??= '0'
  reserveServeStdoutForReadiness()
  enableOsTrustForCerudenRequests()
  trackManagedProviderRelayOwnership()
  stampRuntimeSourceEnv(process.env, null)

  const { isPackaged, appPath, version } = await resolveAppLayout()
  const userDataPath = resolveDesktopUserDataPath()
  process.env.CERUDEN_APP_VERSION = version
  process.env.CERUDEN_USER_DATA = userDataPath
  process.env.CERUDEN_USER_DATA_PATH = userDataPath

  const hasMacPorts =
    isPackaged && process.platform === 'darwin'
      ? await access('/opt/local/bin/port').then(
          () => true,
          () => false
        )
      : false
  seedPackagedProcessPath(isPackaged, hasMacPorts)
  if (isPackaged && process.platform !== 'win32') {
    void import('../shell-environment/hydrate-shell-path').then(
      async ({ hydrateShellPath, mergePathSegments }) => {
        const result = await hydrateShellPath()
        if (result.ok) {
          mergePathSegments(result.segments)
        }
      }
    )
  }

  void import('../../system/system-boot').then(({ readSystemBootId }) => readSystemBootId())

  const hostEnv = createNodeServiceEnvironment({
    getPath(name) {
      if (name === 'userData') {
        return userDataPath
      }
      if (name === 'logs') {
        return join(userDataPath, 'logs')
      }
      return resolveCerudendPath(name)
    },
    getAppPath: () => appPath,
    getVersion: () => version,
    isPackaged: () => isPackaged
  })
  setAppEnvironment(hostEnv.environment)
  const secretStore = createCerudendSecretStore()
  setSecretStore(secretStore)
  setSpeechServiceFactories(cerudendSpeechServiceFactories)

  let shutdownTrigger: CerudendShutdownTrigger | null = null
  let pendingHandover = false
  const handoverWatcher: { current: FastWindowHandoverWatcher | null } = { current: null }
  let activeStore: Store | null = null

  installCerudendProcessErrorGuards(() => shutdownTrigger)

  const startup = startBackendCore({
    userDataPath,
    supervised: false,
    behindFastWindow: true,
    agentHookEnv: isPackaged ? 'production' : 'development',
    options: {
      bind: '127.0.0.1',
      noPairing: true,
      stopWithOwner: true
    },
    onInstanceLockAcquired: (instance) => {
      handoverWatcher.current = watchFastWindowHandover({
        userDataPath,
        pid: instance.pid,
        nonce: instance.nonce,
        onHandover: () => {
          markFastWindowSetupComplete(activeStore)
          if (shutdownTrigger) {
            shutdownTrigger(
              'full window handover',
              undefined,
              SINGLE_INSTANCE_ALREADY_RUNNING_EXIT_CODE
            )
          } else {
            pendingHandover = true
          }
        }
      })
    },
    prepareCliLauncher: async () => {},
    prepareSecrets: async (resolvedUserDataPath) => {
      await prepareCerudendSecretStoreAndMigrate(resolvedUserDataPath, secretStore)
    },
    prepareFirstRunEducation: (store) =>
      prepareFirstRunEducationState(store, { isDev: !isPackaged, isServeMode: false }),
    runQuitHandlers: () => {
      handoverWatcher.current?.close()
      handoverWatcher.current = null
      markFastWindowSetupComplete(activeStore)
      hostEnv.runQuitHandlers()
    },
    exposeRuntime: (_runtime, store) => {
      activeStore = store
    }
  })

  const requestShutdown = installCerudendShutdownSignals(() => stopCerudendAfterStartup(startup))
  shutdownTrigger = requestShutdown
  if (pendingHandover) {
    requestShutdown('full window handover', undefined, SINGLE_INSTANCE_ALREADY_RUNNING_EXIT_CODE)
  }

  const onOwnerGone = (): void => {
    markFastWindowSetupComplete(activeStore)
    requestShutdown('owner gone', undefined, 0)
  }
  try {
    ownerPipe()
      .once('end', onOwnerGone)
      .once('close', onOwnerGone)
      .once('error', onOwnerGone)
      .resume()
  } catch {
    onOwnerGone()
  }

  await startup
  // Re-check after startup in case full Electron requested handover before shutdownTrigger bound.
  await handoverWatcher.current?.checkNow()
  trimHeapAfterStart(() => false, [4_500])
}
