import {
  isCerudenSessionId,
  type CerudenSessionId
} from '../../../../../shared/agent-session/identity/ceruden-session-address'
import {
  clearedInto,
  readAgentSessionRecordStore,
  type AgentSessionRecordReader
} from './structured-session-lineage'

type ClearLineageReader = Pick<
  AgentSessionRecordReader,
  'listRecords' | 'lineageRevision' | 'listClearedFrom' | 'latestClearedFrom'
>

/** Address by the /clear root to preserve Runs and mail; without records, retain the supplied id. */
export function canonicalCerudenSessionId(
  cerudenSessionId: CerudenSessionId,
  store: ClearLineageReader | null = readAgentSessionRecordStore()
): CerudenSessionId {
  return createCanonicalCerudenSessionResolver(store)(cerudenSessionId)
}

/** A chat row's Ceruden session ID: its conversation's /clear root, from one lineage index. */
export function createChatCerudenSessionIdResolver(
  store: ClearLineageReader | null = readAgentSessionRecordStore()
): (sessionId: string) => string {
  const root = createCanonicalCerudenSessionResolver(store)
  return (sessionId) => (isCerudenSessionId(sessionId) ? root(sessionId) : sessionId)
}

/** Clear edges per lineage revision: mail checks ask per message, and must not rescan every record each time. */
const clearEdgesByRevision = new WeakMap<object, ReadonlyMap<string, string>>()

export function createCanonicalCerudenSessionResolver(
  store: ClearLineageReader | null
): (id: CerudenSessionId) => CerudenSessionId {
  if (!store) {
    return (id) => id
  }
  if (store.latestClearedFrom) {
    return (id) =>
      canonicalCerudenSessionFromPredecessor(
        id,
        (session) => store.latestClearedFrom!(session) ?? undefined
      )
  }
  if (store.listClearedFrom) {
    return (id) =>
      canonicalCerudenSessionFromPredecessor(id, (session) =>
        store.listClearedFrom!(session).at(-1)
      )
  }
  const revision = store.lineageRevision?.()
  let clearedFrom = revision ? clearEdgesByRevision.get(revision) : undefined
  if (!clearedFrom) {
    const edges = new Map<string, string>()
    for (const record of store.listRecords()) {
      const next = clearedInto(record)
      if (next) {
        edges.set(next, record.sessionId)
      }
    }
    clearedFrom = edges
    if (revision) {
      clearEdgesByRevision.set(revision, edges)
    }
  }
  const edges = clearedFrom
  return (id) => canonicalCerudenSessionFromEdges(id, edges)
}

export function canonicalCerudenSessionFromEdges(
  cerudenSessionId: CerudenSessionId,
  clearedFrom: ReadonlyMap<string, string>
): CerudenSessionId {
  return canonicalCerudenSessionFromPredecessor(cerudenSessionId, (id) => clearedFrom.get(id))
}

function canonicalCerudenSessionFromPredecessor(
  cerudenSessionId: CerudenSessionId,
  predecessor: (id: string) => string | undefined
): CerudenSessionId {
  // The visited set bounds corrupt chains; valid clear lineage is acyclic.
  let root: string = cerudenSessionId
  const earlier = new Set([root])
  let prior = predecessor(root)
  while (prior && !earlier.has(prior)) {
    earlier.add(prior)
    root = prior
    prior = predecessor(root)
  }
  // Record ids are minted as Ceruden session ids; one that is not cannot name the conversation.
  return isCerudenSessionId(root) ? root : cerudenSessionId
}
