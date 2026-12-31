import { app } from 'electron'
import type { Store } from '../../persistence/loading-store/store'
import type { IpcHandleRegistrar } from '../lazy-ipc-handle-group'
import {
  CLOUD_COMPUTER_PROVIDERS,
  isCloudComputerProvider,
  isCloudComputerRecipe,
  parseCloudComputerPreferences,
  type CerudenCloudAccountSummary,
  type CloudComputerActionResult,
  type CloudComputerKeyResult,
  type CloudComputerList,
  type CloudComputerProvider,
  type CloudComputerProviderKeyStatus,
  type CloudComputerStatus,
  type CloudComputerUrlResult
} from '../../../shared/cloud-computer/cloud-computer'
import {
  ephemeralVmFailure,
  type EphemeralVmFailure
} from '../../../shared/remote-runtime/ephemeral-vm-recipes/ephemeral-vm-failure-copy'
import {
  listEphemeralVmRuntimes,
  updateEphemeralVmRuntimeStatus
} from '../../../shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtime-store'
import { BoatApiError } from '../../cloud-computer/boat-api-errors'
import { toFailure } from '../../cloud-computer/boat-recipe-values'
import { startCerudenCloudSignIn } from '../../cloud-computer/ceruden-cloud-auth'
import type {
  CloudComputerAccount,
  ProviderComputer
} from '../../cloud-computer/cloud-computer-account'
import {
  cerudenCloudClient,
  createCloudComputerAccount,
  verifyCloudComputerProviderKey
} from '../../cloud-computer/cloud-computer-driver'
import {
  ensureCloudComputerSshKey,
  installIdOf,
  readCloudComputerPreferences,
  writeCloudComputerPreferences
} from '../../cloud-computer/cloud-computer-files'
import { joinCloudComputers } from '../../cloud-computer/cloud-computer-inventory'
import {
  clearProviderKey,
  providerKeyProtection,
  readProviderKey,
  saveProviderKey
} from '../../cloud-computer/provider-key-store'
import { changeCloudAccount, readCloudTeam } from '../../cloud-computer/ceruden-cloud-team'
import { cleanupOwnedEphemeralVmRuntime } from '../../ephemeral-vm/owned-runtime-cleanup'

async function readProviderKeyStatus(
  provider: CloudComputerProvider
): Promise<CloudComputerProviderKeyStatus> {
  const keyProtection = await providerKeyProtection(provider)
  try {
    const key = await readProviderKey(provider)
    return {
      key: key ? 'saved' : 'none',
      keyHint: key?.slice(-4) ?? null,
      keyProtection
    }
  } catch {
    return { key: 'unreadable', keyHint: null, keyProtection }
  }
}

async function readManagedAccountSummary(): Promise<CerudenCloudAccountSummary | null> {
  try {
    const key = await readProviderKey('ceruden-cloud')
    if (!key) {
      return null
    }
    const client = cerudenCloudClient(key)
    return client ? await client.me() : null
  } catch {
    return null
  }
}

async function readStatus(): Promise<CloudComputerStatus> {
  const preferences = await readCloudComputerPreferences(app.getPath('userData'))
  const entries = await Promise.all(
    CLOUD_COMPUTER_PROVIDERS.map(
      async (provider) => [provider, await readProviderKeyStatus(provider)] as const
    )
  )
  const providers: Record<CloudComputerProvider, CloudComputerProviderKeyStatus> = {
    'ceruden-cloud': entries[0][1],
    instabox: entries[1][1],
    boat: entries[2][1],
    exe: entries[3][1],
    cloudflare: entries[4][1]
  }
  const managedAccount =
    providers['ceruden-cloud'].key === 'saved' ? await readManagedAccountSummary() : null
  return {
    ...preferences,
    ...providers[preferences.provider],
    providers,
    managedAccount
  }
}

async function resolveProvider(candidate: unknown): Promise<CloudComputerProvider> {
  if (isCloudComputerProvider(candidate)) {
    return candidate
  }
  return (await readCloudComputerPreferences(app.getPath('userData'))).provider
}

async function checkAndSaveKey(
  provider: CloudComputerProvider,
  key: string
): Promise<CloudComputerKeyResult> {
  try {
    const ok = await verifyCloudComputerProviderKey(provider, key)
    if (!ok) {
      return { ok: false, ...ephemeralVmFailure('cloudComputerKeyRefused') }
    }
  } catch (error) {
    if (error instanceof BoatApiError && error.status === null) {
      return { ok: false, ...ephemeralVmFailure('cloudComputerOffline') }
    }
    if (error instanceof BoatApiError && error.status === 401) {
      return { ok: false, ...ephemeralVmFailure('cloudComputerKeyRefused') }
    }
    return { ok: false, ...toFailure(error) }
  }
  await saveProviderKey(provider, key)
  return { ok: true }
}

async function listComputers(): Promise<CloudComputerList> {
  const userDataPath = app.getPath('userData')
  const collected: ProviderComputer[] = []
  let anyQueried = false
  let failure: EphemeralVmFailure | null = null

  await Promise.all(
    CLOUD_COMPUTER_PROVIDERS.map(async (provider) => {
      try {
        const key = await readProviderKey(provider)
        if (!key) {
          return
        }
        const account = createCloudComputerAccount(provider, key)
        if (!account) {
          return
        }
        const listed = await account.list()
        anyQueried = true
        collected.push(...listed)
      } catch (error) {
        failure ??= toFailure(error)
      }
    })
  )

  const found = anyQueried ? collected : null
  const installId = found?.length
    ? installIdOf(await ensureCloudComputerSshKey(userDataPath))
    : null
  // Read after provider answers, so a create that finished meanwhile is matched.
  const runtimes = listEphemeralVmRuntimes(userDataPath)
  return { computers: joinCloudComputers(found, runtimes, installId), failure }
}

/** For computers no record here covers; the others go through their record's own steps. */
async function actOnUnlinked(
  machineId: unknown,
  providerCandidate: unknown,
  act: (account: CloudComputerAccount, id: string) => Promise<void>
): Promise<CloudComputerActionResult> {
  try {
    const provider = await resolveProvider(providerCandidate)
    const key = await readProviderKey(provider)
    if (!key) {
      return { ok: false, ...ephemeralVmFailure('cloudComputerKeyMissing') }
    }
    const account = createCloudComputerAccount(provider, key)
    if (!account) {
      return { ok: false, ...ephemeralVmFailure('cloudComputerKeyRefused') }
    }
    const runtimes = listEphemeralVmRuntimes(app.getPath('userData'))
    const target = joinCloudComputers(await account.list(), runtimes, null).find(
      (computer) => computer.machineId === machineId && computer.runtimeId === null
    )
    if (!target?.machineId) {
      return { ok: false, ...ephemeralVmFailure('cloudComputerGone') }
    }
    await act(account, target.machineId)
    return { ok: true }
  } catch (error) {
    return { ok: false, ...toFailure(error) }
  }
}

/** Drops a record whose computer is on an account this install can no longer reach. */
async function forgetComputer(store: Store, runtimeId: unknown): Promise<void> {
  const userDataPath = app.getPath('userData')
  const record = listEphemeralVmRuntimes(userDataPath).find(({ id }) => id === runtimeId)
  if (
    !record ||
    !isCloudComputerRecipe({ id: record.recipeId }) ||
    record.cleanupLastErrorCode !== 'cloudComputerOtherAccount'
  ) {
    throw new Error('Only a computer on another account can be removed from the list.')
  }
  updateEphemeralVmRuntimeStatus(userDataPath, record.id, {
    status: 'cleaned',
    cleanupStatus: 'succeeded',
    cleanupLastError: null
  })
  await cleanupOwnedEphemeralVmRuntime(store, userDataPath, record.id)
}

async function createBillingUrl(
  page: 'createBillingPortal' | 'buyExtraHours'
): Promise<CloudComputerUrlResult> {
  try {
    const key = await readProviderKey('ceruden-cloud')
    const client = key ? cerudenCloudClient(key) : null
    if (!client) {
      return { ok: false, error: 'Sign in to Ceruden Cloud first.' }
    }
    return { ok: true, url: await client[page]() }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

export function registerCloudComputerHandlers(store: Store, ipc: IpcHandleRegistrar): void {
  ipc.handle('cloudComputer:list', () => listComputers())
  ipc.handle('cloudComputer:sleep', (_event, args: { machineId?: unknown; provider?: unknown }) =>
    actOnUnlinked(args?.machineId, args?.provider, (account, id) => account.sleep(id))
  )
  ipc.handle('cloudComputer:remove', (_event, args: { machineId?: unknown; provider?: unknown }) =>
    actOnUnlinked(args?.machineId, args?.provider, (account, id) => account.remove(id))
  )
  ipc.handle('cloudComputer:forget', (_event, args: { runtimeId?: unknown }) =>
    forgetComputer(store, args?.runtimeId)
  )
  ipc.handle('cloudComputer:status', () => readStatus())
  ipc.handle('cloudComputer:startSignIn', (): CloudComputerUrlResult => {
    const { signInUrl } = startCerudenCloudSignIn()
    return { ok: true, url: signInUrl }
  })
  ipc.handle('cloudComputer:createBillingPortal', () => createBillingUrl('createBillingPortal'))
  ipc.handle('cloudComputer:team', () => readCloudTeam())
  ipc.handle('cloudComputer:changeAccount', (_event, change: unknown) => changeCloudAccount(change))
  ipc.handle('cloudComputer:buyExtraHours', () => createBillingUrl('buyExtraHours'))
  ipc.handle(
    'cloudComputer:saveKey',
    async (_event, args: { key?: unknown; provider?: unknown }) => {
      const key = typeof args?.key === 'string' ? args.key.trim() : ''
      const provider = await resolveProvider(args?.provider)
      // Also keeps line breaks out of the request header; allow up to 2048 chars for exe.dev / CF JSON credentials.
      return /^[\x21-\x7e]{8,2048}$/.test(key)
        ? checkAndSaveKey(provider, key)
        : { ok: false, ...ephemeralVmFailure('cloudComputerKeyRefused') }
    }
  )
  ipc.handle('cloudComputer:clearKey', async (_event, args?: { provider?: unknown }) => {
    const provider = await resolveProvider(args?.provider)
    if (provider === 'ceruden-cloud') {
      const key = await readProviderKey(provider).catch(() => null)
      // Signing out here must work even when Ceruden Cloud can't be reached.
      await (key &&
        cerudenCloudClient(key)
          ?.signOut()
          .catch(() => undefined))
    }
    await clearProviderKey(provider)
    return readStatus()
  })
  ipc.handle('cloudComputer:setPreferences', async (_event, value: unknown) => {
    await writeCloudComputerPreferences(
      app.getPath('userData'),
      parseCloudComputerPreferences(value)
    )
    return readStatus()
  })
}
