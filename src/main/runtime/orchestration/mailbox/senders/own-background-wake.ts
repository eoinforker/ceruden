// A session's own background job waking that session, sent as Ceruden's background-wake sender.
import {
  parseCerudenSessionAddress,
  type CerudenSessionId
} from '../../../../../shared/agent-session/identity/ceruden-session-address'
import { isBackgroundWakeSender } from '../../../../../shared/orchestration/mailbox/background-wake-sender'
import type { OrchestrationSessionCaller } from '../../addressing/orchestration-caller-identity'
import { canonicalCerudenSessionId } from '../../addressing/session-lineage/canonical-ceruden-session-id'
import type { OrchestrationDb } from '../../db/orchestration-db'
import { currentRunCoordinatorCerudenSessionId } from '../../db/runs/run-coordinator-ceruden-session'

/** A send that may go as the background-wake sender: a question or status, only to the caller's own
 *  chat, the Run it coordinates, or its own Dispatch. Anything else keeps the caller's own name. */
export function isOwnBackgroundWakeSend(
  params: { from?: unknown; to?: unknown; type?: unknown },
  caller: OrchestrationSessionCaller,
  db: OrchestrationDb
): boolean {
  const { from, to, type } = params
  if (typeof from !== 'string' || !isBackgroundWakeSender(from) || typeof to !== 'string') {
    return false
  }
  // A wake tells the chat its job ended; it never carries a report or hands over work.
  if (type !== undefined && type !== 'question' && type !== 'status') {
    return false
  }
  const isCaller = (sessionId: CerudenSessionId | null) =>
    sessionId !== null && canonicalCerudenSessionId(sessionId) === caller.cerudenSessionId
  if (to.startsWith('run:')) {
    const run = db.getRun(to.slice('run:'.length))
    return run !== undefined && isCaller(currentRunCoordinatorCerudenSessionId(run))
  }
  if (to.startsWith('dispatch:')) {
    const own = db.getActiveDispatchForIdentity(caller.address, caller.paneKey ?? undefined)
    return own?.id === to.slice('dispatch:'.length)
  }
  return isCaller(parseCerudenSessionAddress(to))
}
