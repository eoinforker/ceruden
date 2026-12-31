import type {
  ThreadTriageState,
  ThreadTriageWakeSignal,
  TriageHostObservation
} from '../home/triage'
import type { HostProfile } from '../host-catalog/host-profile'
import type { AgentListRow } from './agent-list-rows'

export type TriagedAgentRows = Readonly<{
  active: readonly AgentListRow[]
  snoozed: readonly AgentListRow[]
  settled: readonly AgentListRow[]
  quietHostNames: readonly string[]
}>

type TriageStateReader = Readonly<{
  getState: (threadId: string, signal?: ThreadTriageWakeSignal) => ThreadTriageState
  isHostOftenOffline: (hostId: string) => boolean
}>

export function collectTriageHostObservations(
  rows: readonly AgentListRow[]
): readonly TriageHostObservation[] {
  const byHost = new Map<string, boolean>()
  for (const row of rows) {
    if (!byHost.has(row.hostId) || !row.offline) {
      byHost.set(row.hostId, !row.offline)
    }
  }
  return Array.from(byHost, ([id, online]) => ({ id, online }))
}

export function partitionTriagedAgentRows(
  rows: readonly AgentListRow[],
  hosts: readonly HostProfile[],
  reader: TriageStateReader
): TriagedAgentRows {
  const active: AgentListRow[] = []
  const snoozed: AgentListRow[] = []
  const settled: AgentListRow[] = []
  const offlineHostIds = new Set<string>()
  for (const row of rows) {
    if (row.offline) {
      offlineHostIds.add(row.hostId)
    }
    const state = reader.getState(row.key, {
      pendingApproval: row.dotState === 'permission',
      hasError: row.dotState === 'failed'
    })
    if (state === 'snoozed') {
      snoozed.push(row)
    } else if (state === 'settled') {
      settled.push(row)
    } else {
      active.push(row)
    }
  }
  const hostById = new Map(hosts.map((host) => [host.id, host]))
  const quietHostNames: string[] = []
  for (const hostId of offlineHostIds) {
    if (reader.isHostOftenOffline(hostId)) {
      const host = hostById.get(hostId)
      quietHostNames.push(host?.personalName ?? host?.name ?? hostId)
    }
  }
  return { active, snoozed, settled, quietHostNames }
}
