import { isCerudenSessionId, type CerudenSessionId } from './ceruden-session-address'

/** A literal Ceruden session id for a test, checked by the same predicate production uses. */
export function testCerudenSessionId(id: string): CerudenSessionId {
  if (!isCerudenSessionId(id)) {
    throw new Error(`Not a Ceruden session id: ${id}`)
  }
  return id
}
