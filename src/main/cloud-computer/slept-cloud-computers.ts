// The provider's own sleep timer stops a computer without telling Ceruden. Its record must then say
// suspended, or opening the workspace would wait on a dead connection instead of waking it.
import {
  CLOUD_COMPUTER_PROVIDERS,
  isCloudComputerRecipe
} from '../../shared/cloud-computer/cloud-computer'
import {
  listEphemeralVmRuntimes,
  updateEphemeralVmRuntimeStatus
} from '../../shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtime-store'
import type { EphemeralVmRuntimeRecord } from '../../shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtimes'
import { disconnectRuntimeOwnedSshTarget } from '../ephemeral-vm/runtime-ssh'
import { getRecipeVmWaker } from '../runtime/workspaces/sleep/recipe-vm-waker-registry'
import { createCloudComputerAccount } from './cloud-computer-driver'
import type { ProviderComputer } from './cloud-computer-account'
import { readProviderKey } from './provider-key-store'

const SETTLE_MS = 3_000
const STOPPING_RECHECK_MS = 10_000

let timer: ReturnType<typeof setTimeout> | null = null

/** Asks the provider soon; calls that come while one is waiting join it. */
export function checkForSleptCloudComputers(userDataPath: string, delayMs = SETTLE_MS): void {
  timer ??= setTimeout(() => {
    timer = null
    void recordSlept(userDataPath).catch((error: unknown) => {
      // Offline looks the same as asleep from here; the next lost connection asks again.
      console.warn('[cloud-computer] Could not check for sleeping computers:', error)
    })
  }, delayMs)
  timer.unref?.()
}

async function recordSlept(userDataPath: string): Promise<void> {
  const before = listEphemeralVmRuntimes(userDataPath).filter(isRunningCloudComputer)
  if (before.length === 0) {
    return
  }
  const computers = await listEverywhere()
  const now = listEphemeralVmRuntimes(userDataPath)
  for (const record of sleptSince(before, now, computers)) {
    if (record.workspaceId && getRecipeVmWaker()?.state(record.workspaceId, false) === 'waking') {
      continue
    }
    updateEphemeralVmRuntimeStatus(userDataPath, record.id, { status: 'suspended' })
    await disconnectRuntimeOwnedSshTarget(record.sshTargetId).catch(() => undefined)
  }
  const stopping = before.some(({ id }) =>
    computers.some(({ instanceId, state }) => instanceId === id && state === 'stopping')
  )
  if (stopping) {
    checkForSleptCloudComputers(userDataPath, STOPPING_RECHECK_MS)
  }
}

async function listEverywhere(): Promise<ProviderComputer[]> {
  const lists = await Promise.allSettled(
    CLOUD_COMPUTER_PROVIDERS.map(async (provider) => {
      const key = await readProviderKey(provider)
      return (key && (await createCloudComputerAccount(provider, key)?.list())) || []
    })
  )
  return lists.flatMap((list) => {
    if (list.status === 'rejected') {
      console.warn('[cloud-computer] A provider could not list its computers:', list.reason)
      return []
    }
    return list.value
  })
}

/** A record that changed while the provider answered may have been woken since. */
export function sleptSince(
  before: readonly EphemeralVmRuntimeRecord[],
  now: readonly EphemeralVmRuntimeRecord[],
  computers: readonly ProviderComputer[]
): EphemeralVmRuntimeRecord[] {
  return now.filter(
    (record) =>
      isRunningCloudComputer(record) &&
      before.some(({ id, updatedAt }) => id === record.id && updatedAt === record.updatedAt) &&
      computers.some(({ instanceId, state }) => instanceId === record.id && state === 'asleep')
  )
}

function isRunningCloudComputer(record: EphemeralVmRuntimeRecord): boolean {
  return isCloudComputerRecipe({ id: record.recipeId }) && record.status === 'running'
}
