// The approval policy at the relay: every MCP `tools/call` is checked before it reaches the tool's
// server, and a denied or held call is answered here under its own id without being sent.
import type { ServerResponse } from 'node:http'
import type { ToolCallCheck, ToolCallVerdict } from '../../agent-policy/agent-policy-service'

const DENIED_CODE = -32011
const HELD_CODE = -32010
const NOT_SENT = 'Not sent: another call in the same batch needs approval.'

type JsonRpcRequest = {
  jsonrpc?: string
  id?: string | number | null
  method?: string
  params?: unknown
}

type ToolCall = { id: string | number | null; tool: string; args: unknown }

function toolCallOf(message: JsonRpcRequest): ToolCall | null {
  if (message.method !== 'tools/call') {
    return null
  }
  const params: { name?: unknown; arguments?: unknown } =
    message.params && typeof message.params === 'object' ? message.params : {}
  return {
    id: message.id ?? null,
    tool: typeof params.name === 'string' ? params.name : '',
    args: params.arguments ?? null
  }
}

/**
 * Checks each `tools/call` in the body. Returns true when the relay answered (some call was denied or
 * held, or the body is unreadable), so the caller sends nothing upstream; false when every call may go through.
 */
export async function gateRelayToolCalls(
  body: Buffer | undefined,
  res: ServerResponse,
  base: Pick<ToolCallCheck, 'agentId' | 'integration' | 'names'>,
  check: (call: ToolCallCheck) => Promise<ToolCallVerdict>
): Promise<boolean> {
  if (!body || body.length === 0) {
    return false
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(body.toString('utf8'))
  } catch {
    // A body the policy can't read (compressed, UTF-16) could still hold a call its server understands.
    res.writeHead(400, { 'content-type': 'application/json' })
    res.end(
      JSON.stringify({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'The request body must be uncompressed UTF-8 JSON.' }
      })
    )
    return true
  }
  const messages = (Array.isArray(parsed) ? parsed : [parsed]).filter(
    (entry): entry is JsonRpcRequest => !!entry && typeof entry === 'object'
  )
  const calls = messages.map(toolCallOf)
  if (!calls.some(Boolean)) {
    return false
  }

  const verdicts = new Map<ToolCall, ToolCallVerdict>()
  for (const call of calls) {
    if (call) {
      verdicts.set(call, await check({ ...base, tool: call.tool, args: call.args }))
    }
  }
  if ([...verdicts.values()].every((verdict) => verdict.effect === 'allow')) {
    return false
  }

  const errors = messages.flatMap((message, index) => {
    if (message.id === undefined || message.id === null) {
      return []
    }
    const verdict = calls[index] ? verdicts.get(calls[index]!) : undefined
    const error =
      verdict?.effect === 'deny'
        ? { code: DENIED_CODE, message: verdict.message }
        : verdict?.effect === 'ask'
          ? { code: HELD_CODE, message: verdict.message, data: { approvalId: verdict.approvalId } }
          : { code: HELD_CODE, message: NOT_SENT }
    return [{ jsonrpc: '2.0', id: message.id, error }]
  })
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify(Array.isArray(parsed) ? errors : (errors[0] ?? null)))
  return true
}
