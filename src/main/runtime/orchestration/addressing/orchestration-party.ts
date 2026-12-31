import {
  formatCerudenSessionAddress,
  isCerudenSessionId,
  parseCerudenSessionAddress,
  type CerudenSessionId
} from '../../../../shared/agent-session/identity/ceruden-session-address'
import { ORCHESTRATION_SESSION_CALLER_ERROR_CODES as CODES } from '../../../../shared/orchestration/orchestration-session-caller-codes'
import {
  isRecordedStructuredWorkerSession,
  resolveStructuredWorkerIdentity,
  resolveStructuredWorkerIdentityForRoot
} from '../terminal-authority/structured-sessions/structured-worker-authority'
import type { StructuredWorkerIdentity } from '../terminal-authority/structured-sessions/structured-worker-identity'
import { canonicalCerudenSessionId } from './session-lineage/canonical-ceruden-session-id'
import type { OrchestrationDb } from '../db/orchestration-db'
import type { SessionPartyReader } from './session-party-reader'
import { mailboxAddressOf } from './orchestration-caller-identity'
import type { OrchestrationPartyIdentity as OrchestrationParty } from '../../../../shared/orchestration/mailbox/orchestration-party-identity'
import { OrchestrationError } from '../orchestration-error'

/** A party named by a Ceruden session id: a structured worker, or a chat. */
export type OrchestrationSessionParty = OrchestrationParty &
  Readonly<{ cerudenSessionId: CerudenSessionId }>

const NO_EFFECTS = { effectsApplied: false } as const

/** The party a Ceruden session id names. Throws when it is a worker this host lost the identity of. */
export function resolveCerudenSessionParty(
  cerudenSessionId: CerudenSessionId,
  db: SessionPartyReader | null | undefined,
  store?: Parameters<typeof canonicalCerudenSessionId>[1]
): OrchestrationSessionParty {
  const id = canonicalCerudenSessionId(cerudenSessionId, store)
  const worker = resolveStructuredWorkerIdentityForRoot(id, db)
  const party = sessionPartyFromWorkerIdentity(
    id,
    worker,
    !worker && Boolean(db && isRecordedStructuredWorkerSession(id, db))
  )
  if (!party) {
    // Without its handle, one worker would split into two parties and bind as a chat.
    throw new OrchestrationError(
      CODES.notLive,
      `Agent session ${id} is a structured worker whose worker identity this host no longer has, so orchestration cannot address it. No effects were applied.`,
      NO_EFFECTS
    )
  }
  return party
}

export function sessionPartyFromWorkerIdentity(
  id: CerudenSessionId,
  worker: Pick<StructuredWorkerIdentity, 'handle' | 'paneKey'> | null,
  recordedWorker: boolean
): OrchestrationSessionParty | undefined {
  if (!worker && recordedWorker) {
    return undefined
  }
  const key = { terminalHandle: worker?.handle ?? null, cerudenSessionId: id }
  return {
    ...key,
    address: mailboxAddressOf(key) ?? formatCerudenSessionAddress(id),
    paneKey: worker?.paneKey ?? null
  }
}

/** The party an address names; a PTY handle is itself and costs no lookup. */
export function resolveOrchestrationParty(
  address: string,
  db: OrchestrationDb | null | undefined
): OrchestrationParty {
  const cerudenSessionId = parseCerudenSessionAddress(address)
  if (cerudenSessionId) {
    return resolveCerudenSessionParty(cerudenSessionId, db)
  }
  const worker = resolveStructuredWorkerIdentity(address, db)
  return {
    address,
    terminalHandle: address,
    paneKey: worker?.paneKey ?? null,
    cerudenSessionId:
      worker && isCerudenSessionId(worker.sessionId)
        ? canonicalCerudenSessionId(worker.sessionId)
        : null
  }
}

/** How a preamble names a party: a session by its Ceruden session ID (its `/clear` root), else its handle. */
export function cerudenSessionIdOrHandle(
  address: string,
  db: OrchestrationDb | null | undefined
): string {
  const { cerudenSessionId } = resolveOrchestrationParty(address, db)
  return cerudenSessionId === null ? address : formatCerudenSessionAddress(cerudenSessionId)
}

/** A caller named by a param: naming a chat's address proves nothing, unlike its own session id. */
export function resolveDeclaredCallerParty(
  address: string,
  db: OrchestrationDb | null | undefined
): OrchestrationParty {
  const party = resolveOrchestrationParty(address, db)
  if (party.terminalHandle === null) {
    throw new OrchestrationError(
      CODES.chatNotDeclarable,
      `Agent session ${party.cerudenSessionId} is a chat, and a chat is identified only by the Ceruden session ID its own environment sends, never by naming it. No effects were applied.`,
      NO_EFFECTS
    )
  }
  return party
}

/** Resolve terminals, workers and chats; chat assignments use the /clear root address for later reports. */
export function resolveDispatchAssigneeParty(
  address: string,
  db: OrchestrationDb | null | undefined
): OrchestrationParty {
  return resolveOrchestrationParty(address, db)
}
