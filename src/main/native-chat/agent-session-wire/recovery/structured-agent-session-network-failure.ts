// Classify persisted turn failures that are clearly transient network, transport, or gateway cuts.

import { readAgentSessionFailureFact } from '../../../../shared/agent-session/failures/agent-session-failure'
import { isRootAgentJournalItem } from '../../../../shared/agent-session/journal/agent-session-journal-producer'
import type { AgentJournalSnapshot } from '../../../../shared/agent-session/journal/agent-session-journal-types'
import { readAgentJournalTurn } from '../../../../shared/agent-session/lifecycle/records/agent-session-turn-record'
import { nativeChatUsageLimitOfRow } from '../../../../shared/native-chat/transcript/continuation/native-chat-usage-limit-cut'

const ALLOWED_TYPED_FAILURE_KINDS: ReadonlySet<string> = new Set([
  'providerResponseFailed',
  'providerUnavailable'
])

const NON_RETRYABLE_STATUS_PATTERN =
  /(?:\b(?:api error|http|status(?:\s+code)?|error_status|httpstatuscode|api_error_status)\s*[:=]?\s*(?:400|401|402|403|404|405|409|413|422|429)\b|\(\s*(?:http\s+)?(?:400|401|402|403|404|405|409|413|422|429)\s*\)|(?:^|[\s(])(?:400|401|402|403|404|422|429)\s+(?:bad request|unauthorized|payment required|forbidden|not found|unprocessable|too many requests)\b|^\s*(?:400|401|402|403|404|422|429)(?:\s|$))/i

const NON_RETRYABLE_TEXT_PATTERN =
  /\b(?:authentication_error|authentication_failed|invalid_api_key|invalid api key|unauthorized|not logged in|token_revoked|api_key_auth_disabled|permission_error|forbidden|credit balance is too low|billing|rate_limit_error|rate_limit|ratelimitexceeded|rate limit|too many requests|usage limit|quota exceeded|out of (?:extra )?usage|hit your (?:usage )?limit|invalid_request_error|invalid request|not_found_error|model_not_found|context_length_exceeded|prompt is too long|maximum context length|content_policy|safety policy|policy violation|cancelled by user|canceled by user|interrupted by user|aborted by user|terminated by user|terminated by policy)\b/i

const TRANSIENT_NETWORK_CODE_PATTERN =
  /\b(?:ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|EPIPE|ECONNABORTED|ENETDOWN|ESOCKETTIMEDOUT|UND_ERR_CONNECT_TIMEOUT|UND_ERR_SOCKET|UND_ERR_HEADERS_TIMEOUT|UND_ERR_BODY_TIMEOUT|UND_ERR_ABORTED)\b/i

const TRANSIENT_NETWORK_TEXT_PATTERN =
  /\b(?:socket hang up|fetch failed|connection error|network error|connection reset|connection refused|connection closed|connection timed out|network is unreachable|host is unreachable|unable to connect|failed to fetch|request timed out|timed out|premature close|other side closed|stream disconnected|upstream connect error|upstream request timeout|client network socket disconnected|bad gateway|service (?:is )?(?:temporarily )?unavailable|gateway time-?out|overloaded_error|serveroverloaded|temporarily overloaded|overloaded|terminated)\b/i

const TRANSIENT_GATEWAY_STATUS_PATTERN =
  /(?:\b(?:api error|http|status(?:\s+code)?|error_status|httpstatuscode|api_error_status)\s*[:=]?\s*(?:502|503|504|52[0-9])\b|\(\s*(?:http\s+)?(?:502|503|504|52[0-9])\s*\)|^\s*(?:502|503|504|52[0-9])(?:\s|$))/i

const FRAME_STATUS_KEYS = new Set([
  'status',
  'status_code',
  'error_status',
  'api_error_status',
  'apiErrorStatus',
  'httpStatusCode'
])

const FRAME_ERROR_KEYS = new Set([
  'result',
  'errors',
  'error',
  'message',
  'detail',
  'details',
  'additionalDetails',
  'reason',
  'api_error',
  'apiError',
  'api_error_code',
  'apiErrorCode',
  'api_error_type',
  'apiErrorType',
  'code',
  'type',
  'codexErrorInfo'
])

function collectFrameErrorParts(value: unknown, out: string[], depth = 0): void {
  if (depth > 4 || value === null || value === undefined) {
    return
  }
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed) {
      out.push(trimmed)
    }
    return
  }
  if (Array.isArray(value)) {
    for (const entry of value.slice(0, 8)) {
      collectFrameErrorParts(entry, out, depth + 1)
    }
    return
  }
  if (typeof value !== 'object') {
    return
  }
  for (const [key, nested] of Object.entries(value)) {
    if (FRAME_STATUS_KEYS.has(key) && typeof nested === 'number' && Number.isInteger(nested)) {
      out.push(`HTTP ${nested}`)
      continue
    }
    if (key === 'codexErrorInfo' && nested && typeof nested === 'object') {
      for (const [errorName, info] of Object.entries(nested)) {
        out.push(errorName)
        collectFrameErrorParts(info, out, depth + 1)
      }
      continue
    }
    if (FRAME_ERROR_KEYS.has(key)) {
      if (key === 'type' && (nested === 'result' || nested === 'error' || nested === 'assistant')) {
        continue
      }
      collectFrameErrorParts(nested, out, depth + 1)
    }
  }
}

function providerFrameErrorText(head: string | undefined): string[] {
  if (!head) {
    return []
  }
  try {
    const parsed: unknown = JSON.parse(head)
    const parts: string[] = []
    collectFrameErrorParts(parsed, parts)
    return parts
  } catch {
    return []
  }
}

/** True only for clearly transient transport, network, or upstream gateway failures. */
export function isTransientNetworkFailureText(text: string): boolean {
  const trimmed = text.trim()
  if (!trimmed) {
    return false
  }
  if (NON_RETRYABLE_STATUS_PATTERN.test(trimmed) || NON_RETRYABLE_TEXT_PATTERN.test(trimmed)) {
    return false
  }
  return (
    TRANSIENT_NETWORK_CODE_PATTERN.test(trimmed) ||
    TRANSIENT_GATEWAY_STATUS_PATTERN.test(trimmed) ||
    TRANSIENT_NETWORK_TEXT_PATTERN.test(trimmed)
  )
}

/** Classify a failed turn snapshot strictly from its persisted failure fact and error text. */
export function isTransientNetworkTurnFailure(
  snapshot: Pick<AgentJournalSnapshot, 'items' | 'submissions'> & { quotaStop?: unknown },
  turnItemId: string
): boolean {
  if (snapshot.quotaStop !== undefined) {
    return false
  }
  const { items } = snapshot
  const start = items.findIndex(
    (item) =>
      isRootAgentJournalItem(item) &&
      item.itemId === turnItemId &&
      readAgentJournalTurn(item.body) !== null
  )
  if (start === -1) {
    return false
  }
  const turn = readAgentJournalTurn(items[start]!.body)
  if (!turn || turn.outcome !== 'failure') {
    return false
  }
  const next = items.findIndex(
    (item, index) =>
      index > start && isRootAgentJournalItem(item) && readAgentJournalTurn(item.body) !== null
  )
  const row = items.findLast(
    (item, index) =>
      isRootAgentJournalItem(item) &&
      item.body.kind === 'status' &&
      (item.body.failure
        ? item.body.failure.kind !== 'providerRetrying'
        : item.body.tone === 'error') &&
      (item.turnScope
        ? item.turnScope.kind === 'turn' && item.turnScope.turnItemId === turnItemId
        : index > start && (next === -1 || index < next))
  )
  const rejection = snapshot.submissions.findLast(
    (entry) =>
      entry.dispatchState === 'rejected' &&
      entry.answeredInTurn?.turnItemId === turnItemId &&
      entry.answeredInTurn.via === 'start'
  )
  if (rejection?.rejection !== undefined) {
    const rejectionFact = readAgentSessionFailureFact(rejection.rejection)
    if (!rejectionFact || !ALLOWED_TYPED_FAILURE_KINDS.has(rejectionFact.kind)) {
      return false
    }
  }
  if (!row || row.body.kind !== 'status') {
    return rejection?.reason ? isTransientNetworkFailureText(rejection.reason) : false
  }
  if (nativeChatUsageLimitOfRow(row) !== null) {
    return false
  }
  const fact = readAgentSessionFailureFact(row.body.failure)
  if (row.body.failure !== undefined) {
    if (!fact || !ALLOWED_TYPED_FAILURE_KINDS.has(fact.kind)) {
      return false
    }
  }
  const parts: string[] = []
  if (fact?.detail?.text) {
    parts.push(fact.detail.text)
  }
  if (row.body.text) {
    parts.push(row.body.text)
  }
  parts.push(...providerFrameErrorText(row.body.providerFrame?.payload.head))
  if (rejection?.reason) {
    parts.push(rejection.reason)
  }
  return isTransientNetworkFailureText(parts.join('\n'))
}
