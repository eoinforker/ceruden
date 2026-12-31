import {
  parseCerudenSessionAddress,
  type CerudenSessionId
} from '../../../../../shared/agent-session/identity/ceruden-session-address'
import { structuredWorkerCerudenSessionIdForIncarnation } from '../../terminal-authority/structured-sessions/structured-worker-identity'
import { canonicalCerudenSessionId } from './canonical-ceruden-session-id'

/** Resolve structured incarnations or chat addresses to bare session ids; PTYs have none. */
export function dispatchAssigneeCerudenSessionId(assignee: {
  handle: string
  processIncarnation: string | null | undefined
}): CerudenSessionId | null {
  const cerudenSessionId =
    structuredWorkerCerudenSessionIdForIncarnation(assignee.processIncarnation) ??
    parseCerudenSessionAddress(assignee.handle)
  return cerudenSessionId === null ? null : canonicalCerudenSessionId(cerudenSessionId)
}
