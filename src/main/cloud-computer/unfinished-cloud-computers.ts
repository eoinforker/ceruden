// Deletes what a crash, quit or outage left behind, because a computer nobody uses still costs money.
import type { Store } from '../persistence/loading-store/store'
import { isCloudComputerRecipe } from '../../shared/cloud-computer/cloud-computer'
import { listEphemeralVmRuntimes } from '../../shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtime-store'
import { onEphemeralVmRuntimesChanged } from '../../shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtime-store-events'
import type { EphemeralVmRuntimeRecord } from '../../shared/remote-runtime/ephemeral-vm-store/ephemeral-vm-runtimes'
import { cleanupOwnedEphemeralVmRuntime } from '../ephemeral-vm/owned-runtime-cleanup'

const FIRST_RETRY_MS = 5 * 60_000
const MAX_RETRY_MS = 60 * 60_000

/** A create that never finished holds no work; a failed or cut-off delete was already asked for. */
export function isUnfinishedCloudComputer(record: EphemeralVmRuntimeRecord): boolean {
  if (
    !isCloudComputerRecipe({ id: record.recipeId }) ||
    record.cleanupLastErrorCode === 'cleanupStopped'
  ) {
    return false
  }
  return (
    (record.status === 'failed' && !record.recipeResult) ||
    record.status === 'cleanup_failed' ||
    record.status === 'cleanup_pending'
  )
}

let watching = false

/** Now, and again after any record changes, until none is left to delete. */
export function watchUnfinishedCloudComputers(store: Store, userDataPath: string): void {
  if (watching) {
    return
  }
  watching = true
  let timer: ReturnType<typeof setTimeout> | null = null
  let retryMs = FIRST_RETRY_MS
  let deleting = false

  const schedule = (): void => {
    if (deleting) {
      return
    }
    timer ??= setTimeout(() => {
      timer = null
      void sweep()
    }, retryMs)
    timer.unref?.()
  }

  const sweep = async (): Promise<void> => {
    deleting = true
    let someLeft = true
    try {
      // Leaves each one deleted, or marked as a failed delete the user is warned about.
      for (const { id } of listUnfinished(userDataPath)) {
        await cleanupOwnedEphemeralVmRuntime(store, userDataPath, id)
      }
      someLeft = listUnfinished(userDataPath).length > 0
    } catch (error) {
      console.warn('[cloud-computer] Could not delete unfinished computers:', error)
    }
    deleting = false
    if (someLeft) {
      schedule()
      retryMs = Math.min(retryMs * 2, MAX_RETRY_MS)
    } else {
      retryMs = FIRST_RETRY_MS
    }
  }

  onEphemeralVmRuntimesChanged(schedule)
  void sweep()
}

function listUnfinished(userDataPath: string): EphemeralVmRuntimeRecord[] {
  return listEphemeralVmRuntimes(userDataPath).filter(isUnfinishedCloudComputer)
}
