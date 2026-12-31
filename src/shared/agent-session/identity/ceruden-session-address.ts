import { isAgentSessionId } from './agent-session-id'
import { isTerminalHandle } from '../../terminal/terminal-handle-prefix'
import { CERUDEN_SESSION_ADDRESS_PREFIX } from './ceruden-session-address-prefix'

/** Ceruden-minted structured session identity (record id/CERUDEN_AGENT_SESSION_ID), never provider identity. Orchestration stores bare lineage-root ids after /clear,
 * not live replacement ids; derive mail spelling ceruden_session_id:<id> alongside run:/dispatch: addresses.
 * Resolve execution location from records. PTYs have no id today; never use pane keys because later agents inherit panes. */

declare const cerudenSessionIdBrand: unique symbol
declare const cerudenSessionAddressBrand: unique symbol

/** A bare Ceruden session id; only `isCerudenSessionId` and `parseCerudenSessionAddress` produce one. */
export type CerudenSessionId = string & { readonly [cerudenSessionIdBrand]: true }
/** An `ceruden_session_id:<id>` mail address; only `formatCerudenSessionAddress` produces one. */
export type CerudenSessionAddress = string & { readonly [cerudenSessionAddressBrand]: true }

export function isCerudenSessionId(id: string): id is CerudenSessionId {
  return isAgentSessionId(id) && !isTerminalHandle(id)
}

/** A plain random UUID; the agent is on the record, never in the ID. */
export function createCerudenSessionId(randomUuid: () => string): CerudenSessionId {
  const id = randomUuid()
  // Always true for a UUID; the check brands the id without a type assertion.
  if (!isCerudenSessionId(id)) {
    throw new Error(`Not a Ceruden session id: ${id}`)
  }
  return id
}

export function formatCerudenSessionAddress(
  cerudenSessionId: CerudenSessionId
): CerudenSessionAddress {
  const address = `${CERUDEN_SESSION_ADDRESS_PREFIX}${cerudenSessionId}`
  // Always true for a checked id; the check brands the address without a type assertion.
  if (!isCerudenSessionAddress(address)) {
    throw new Error(`Not a Ceruden session id: ${cerudenSessionId}`)
  }
  return address
}

/** The bare Ceruden session id of an `ceruden_session_id:<id>` address; anything else reads as null. */
export function parseCerudenSessionAddress(
  address: string | null | undefined
): CerudenSessionId | null {
  if (!address?.startsWith(CERUDEN_SESSION_ADDRESS_PREFIX)) {
    return null
  }
  const id = address.slice(CERUDEN_SESSION_ADDRESS_PREFIX.length)
  return isCerudenSessionId(id) ? id : null
}

function isCerudenSessionAddress(address: string): address is CerudenSessionAddress {
  return parseCerudenSessionAddress(address) !== null
}
