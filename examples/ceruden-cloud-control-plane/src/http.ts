const DEFAULT_MAX_BODY_BYTES = 4 * 1024 * 1024

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff'
    }
  })
}

/** The error shape Boat uses, so the app reads our refusals the way it reads Boat's. */
export function errorResponse(status: number, code: string, message: string): Response {
  return jsonResponse({ code, message, error: message }, status)
}

export function readRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? { ...value } : {}
}

export function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key]
  return typeof value === 'string' ? value.trim() : ''
}

export async function readBoundedText(
  message: Request | Response,
  maxBytes: number
): Promise<string | null> {
  const declared = Number(message.headers.get('content-length') ?? 0)
  if (declared > maxBytes) {
    return null
  }
  if (!message.body) {
    return ''
  }
  const reader = message.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) {
      break
    }
    size += value.byteLength
    if (size > maxBytes) {
      await reader.cancel().catch(() => {})
      return null
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  return new TextDecoder().decode(bytes)
}

export async function readJsonBody(
  message: Request | Response,
  maxBytes = DEFAULT_MAX_BODY_BYTES
): Promise<Record<string, unknown>> {
  const text = await readBoundedText(message, maxBytes)
  if (!text) {
    return {}
  }
  try {
    return readRecord(JSON.parse(text))
  } catch {
    return {}
  }
}
