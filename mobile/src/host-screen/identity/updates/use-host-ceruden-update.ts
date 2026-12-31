import { useCallback, useSyncExternalStore } from 'react'
import {
  readHostCerudenUpdateState,
  subscribeHostCerudenUpdate,
  subscribeHostCerudenUpdates,
  type HostCerudenUpdate
} from './host-ceruden-update'

/** The version a restart the phone asked for is heading to, while the computer is away. */
export function useHostCerudenRestartingTo(key: string): string | null {
  const restartingTo = (): string | null => {
    const entry = readHostCerudenUpdateState(key).entry
    return entry?.phase === 'restarting' ? entry.targetVersion : null
  }
  return useSyncExternalStore(useKeySubscription(key), restartingTo, restartingTo)
}

/** The keys among these whose update passes `due`, joined by newlines: a string, so only a change in
 *  that set re-renders. */
export function useDueHostCerudenUpdateKeys(
  keys: readonly string[],
  due: (update: HostCerudenUpdate) => boolean
): string {
  const dueKeys = (): string =>
    keys.filter((key) => due(readHostCerudenUpdateState(key))).join('\n')
  return useSyncExternalStore(subscribeHostCerudenUpdates, dueKeys, dueKeys)
}

export function useHostCerudenUpdate(key: string): HostCerudenUpdate {
  const snapshot = (): HostCerudenUpdate => readHostCerudenUpdateState(key)
  return useSyncExternalStore(useKeySubscription(key), snapshot, snapshot)
}

function useKeySubscription(key: string): (listener: () => void) => () => void {
  return useCallback((listener: () => void) => subscribeHostCerudenUpdate(key, listener), [key])
}
