// Reads and dismisses unfinished work on this computer and the connected ones.
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'
import { getReachableRuntimeEnvironmentIds } from '@/hooks/ipc-events/runtime-events/runtime-environment-subscription-selection'
import { useAppStore } from '@/store'
import type { RuntimeClientTarget } from '../../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import type { UnfinishedWorkFound } from '../../../../../../shared/unfinished-work/unfinished-work-results'
import type { HostedUnfinishedItem } from './UnfinishedWorkList'

export type UnfinishedWorkReading = {
  items: HostedUnfinishedItem[]
  moreWorkspaces: boolean
  at: number
}

export function unfinishedTarget(environmentId: string | null): RuntimeClientTarget {
  return environmentId ? { kind: 'environment', environmentId } : { kind: 'local' }
}

/** Null when no computer could answer; an older one has nothing to say. */
export async function readUnfinishedWork(): Promise<UnfinishedWorkReading | null> {
  const hosts = [null, ...getReachableRuntimeEnvironmentIds(useAppStore.getState())]
  const readings = await Promise.all(
    hosts.map(async (environmentId) => {
      try {
        const found = await callRuntimeRpc<UnfinishedWorkFound>(
          unfinishedTarget(environmentId),
          'unfinished.list'
        )
        return { environmentId, found }
      } catch {
        return null
      }
    })
  )
  const answered = readings.flatMap((reading) => (reading ? [reading] : []))
  if (answered.length === 0) {
    return null
  }
  return {
    items: answered
      .flatMap(({ environmentId, found }) =>
        found.items.map((item) => ({ ...item, environmentId }))
      )
      .sort((left, right) => right.at - left.at),
    moreWorkspaces: answered.some(({ found }) => found.moreWorkspaces),
    at: Date.now()
  }
}
