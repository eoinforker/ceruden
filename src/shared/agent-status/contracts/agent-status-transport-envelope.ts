import type {
  AgentStatusStoreMutation,
  AgentStatusStoreSnapshot
} from '../store/agent-status-store-contract'
import {
  isAgentStatusStoreEpoch,
  parseAgentStatusStoreMutation,
  parseAgentStatusStoreSnapshot
} from '../store/agent-status-store-codec'

export type AgentStatusSnapshotEnvelope = {
  type: 'snapshot'
  snapshot: AgentStatusStoreSnapshot
}

export type AgentStatusMutationEnvelope = {
  type: 'mutation'
  epoch: string
  previousRevision: number
  revision: number
  mutation: AgentStatusStoreMutation
}

export type AgentStatusTransportEnvelope = AgentStatusSnapshotEnvelope | AgentStatusMutationEnvelope

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasExactKeys(record: Record<string, unknown>, expected: readonly string[]): boolean {
  const keys = Object.keys(record)
  return keys.length === expected.length && keys.every((key) => expected.includes(key))
}

function isRevision(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function parseAgentStatusTransportEnvelope(
  value: unknown
): AgentStatusTransportEnvelope | null {
  if (!isRecord(value)) {
    return null
  }
  if (value.type === 'snapshot' && hasExactKeys(value, ['type', 'snapshot'])) {
    const snapshot = parseAgentStatusStoreSnapshot(value.snapshot)
    return snapshot ? { type: 'snapshot', snapshot } : null
  }
  if (
    value.type !== 'mutation' ||
    !hasExactKeys(value, ['type', 'epoch', 'previousRevision', 'revision', 'mutation']) ||
    !isAgentStatusStoreEpoch(value.epoch) ||
    !isRevision(value.previousRevision) ||
    !isRevision(value.revision) ||
    value.revision !== value.previousRevision + 1
  ) {
    return null
  }
  const mutation = parseAgentStatusStoreMutation(value.mutation)
  return mutation
    ? {
        type: 'mutation',
        epoch: value.epoch,
        previousRevision: value.previousRevision,
        revision: value.revision,
        mutation
      }
    : null
}
