// How the relay ends a call it could not complete: a started stream is cut, anything else gets a refusal.
import type { ServerResponse } from 'node:http'
import { RelayRefusal } from './bot-tool-relay-requests'

/** Why a call was aborted: the agent hung up, or the tool, its sign-in or the bot went. */
export const AGENT_LEFT = Symbol('agent left')
export const CREDENTIAL_ENDED = Symbol('credential ended')
export const SESSION_ENDED = 'This tool’s session ended. Start a new one.'

export function failRelayCall(
  res: ServerResponse,
  signal: AbortSignal | undefined,
  error: unknown,
  label: string
) {
  const reason: unknown = signal?.aborted ? signal.reason : null
  if (reason === AGENT_LEFT || res.headersSent) {
    // A stream that started is cut, never replayed: the call may already have run.
    res.destroy()
    return
  }
  const refusal =
    reason === CREDENTIAL_ENDED
      ? new RelayRefusal(404, SESSION_ENDED)
      : error instanceof RelayRefusal
        ? error
        : new RelayRefusal(502, 'Ceruden couldn’t reach this tool’s server.')
  if (refusal.status >= 500 && label) {
    console.warn(`[bot-tool-relay] ${label} failed: ${refusal.message}`)
  }
  res.writeHead(refusal.status, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ error: refusal.message }))
}
