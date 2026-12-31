// Original MIT clean-room implementation of ephemeral over-the-shoulder sharing for Ceruden.

import type * as http from 'node:http'
import type {
  ShoulderActionRequest,
  ShoulderOpenTargetRequest,
  ShoulderTargetAdapter,
  ShoulderTargetKind
} from './types'

export const MAX_SHOULDER_ACTION_TYPE_CHARS = 128
export const MAX_SHOULDER_TARGET_ID_CHARS = 256
export const MAX_SHOULDER_LABEL_CHARS = 256
export const MAX_SHOULDER_URL_CHARS = 2048

const VALID_TARGET_KINDS = new Set<string>(['terminal', 'browser', 'preview'])
const FORBIDDEN_JSON_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

export type BodyReadResult =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly status: 400 | 413; readonly error: string }

function securityHeaders(contentType: string, closeConnection = false): http.OutgoingHttpHeaders {
  return {
    'Content-Type': contentType,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    ...(closeConnection ? { Connection: 'close' } : {})
  }
}

export function sendSerializedJson(
  res: http.ServerResponse,
  status: number,
  payload: string,
  closeConnection = false,
  extraHeaders?: http.OutgoingHttpHeaders
): void {
  if (res.writableEnded) {
    return
  }
  res.writeHead(status, {
    ...securityHeaders('application/json; charset=utf-8', closeConnection),
    ...extraHeaders
  })
  res.end(payload)
}

export function sendJson(
  res: http.ServerResponse,
  status: number,
  body: unknown,
  closeConnection = false,
  extraHeaders?: http.OutgoingHttpHeaders
): void {
  if (res.writableEnded) {
    return
  }
  sendSerializedJson(res, status, JSON.stringify(body), closeConnection, extraHeaders)
}

export function sendText(res: http.ServerResponse, status: number, body: string): void {
  if (res.writableEnded) {
    return
  }
  res.writeHead(status, securityHeaders('text/plain; charset=utf-8'))
  res.end(body)
}

export function decodeSegment(raw: string): string | null {
  try {
    return decodeURIComponent(raw)
  } catch {
    return null
  }
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function stripPrototypeKeys(key: string, value: unknown): unknown {
  return FORBIDDEN_JSON_KEYS.has(key) ? undefined : value
}

export function readBoundedJsonBody(
  req: http.IncomingMessage,
  maxBytes: number
): Promise<BodyReadResult> {
  const rawLength = req.headers['content-length']
  if (typeof rawLength === 'string' && rawLength.trim().length > 0) {
    const declared = Number(rawLength)
    if (Number.isFinite(declared) && declared > maxBytes) {
      req.resume()
      return Promise.resolve({ ok: false, status: 413, error: 'Request body too large' })
    }
  }
  return new Promise<BodyReadResult>((resolve) => {
    const chunks: Buffer[] = []
    let totalBytes = 0
    let tooLarge = false
    let settled = false
    const finish = (result: BodyReadResult): void => {
      if (!settled) {
        settled = true
        resolve(result)
      }
    }
    req.on('data', (chunk: Buffer | string) => {
      if (tooLarge || settled) {
        return
      }
      const buf = typeof chunk === 'string' ? Buffer.from(chunk, 'utf8') : chunk
      totalBytes += buf.byteLength
      if (totalBytes > maxBytes) {
        tooLarge = true
        chunks.length = 0
        finish({ ok: false, status: 413, error: 'Request body too large' })
        return
      }
      chunks.push(buf)
    })
    req.on('end', () => {
      if (settled || tooLarge) {
        return
      }
      const text = Buffer.concat(chunks, totalBytes).toString('utf8').trim()
      if (text.length === 0) {
        finish({ ok: false, status: 400, error: 'Request body must be valid JSON' })
        return
      }
      try {
        finish({ ok: true, value: JSON.parse(text, stripPrototypeKeys) as unknown })
      } catch {
        finish({ ok: false, status: 400, error: 'Request body must be valid JSON' })
      }
    })
    req.on('error', () => finish({ ok: false, status: 400, error: 'Failed to read request body' }))
    req.on('aborted', () => finish({ ok: false, status: 400, error: 'Request aborted' }))
  })
}

export function parseActionRequest(value: unknown): ShoulderActionRequest | null {
  if (!isPlainRecord(value) || typeof value.type !== 'string') {
    return null
  }
  const type = value.type.trim()
  if (type.length === 0 || type.length > MAX_SHOULDER_ACTION_TYPE_CHARS) {
    return null
  }
  if (
    value.targetId !== undefined &&
    (typeof value.targetId !== 'string' || value.targetId.length > MAX_SHOULDER_TARGET_ID_CHARS)
  ) {
    return null
  }
  if (value.payload !== undefined && !isPlainRecord(value.payload)) {
    return null
  }
  return {
    type,
    ...(value.targetId !== undefined ? { targetId: value.targetId } : {}),
    ...(value.payload !== undefined ? { payload: value.payload } : {})
  }
}

function isAllowedTargetUrl(raw: string): boolean {
  if (raw.length === 0 || raw.length > MAX_SHOULDER_URL_CHARS) {
    return false
  }
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i)
    if (code <= 0x1f || code === 0x7f) {
      return false
    }
  }
  try {
    const parsed = new URL(raw)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

export function parseOpenTargetRequest(value: unknown): ShoulderOpenTargetRequest | null {
  if (
    !isPlainRecord(value) ||
    typeof value.kind !== 'string' ||
    !VALID_TARGET_KINDS.has(value.kind)
  ) {
    return null
  }
  if (
    value.label !== undefined &&
    (typeof value.label !== 'string' || value.label.length > MAX_SHOULDER_LABEL_CHARS)
  ) {
    return null
  }
  if (
    value.url !== undefined &&
    (typeof value.url !== 'string' || !isAllowedTargetUrl(value.url))
  ) {
    return null
  }
  if (value.options !== undefined && !isPlainRecord(value.options)) {
    return null
  }
  return {
    kind: value.kind as ShoulderTargetKind,
    ...(value.label !== undefined ? { label: value.label } : {}),
    ...(value.url !== undefined ? { url: value.url } : {}),
    ...(value.options !== undefined ? { options: value.options } : {})
  }
}

export function formatBaseUrl(host: string, port: number): string {
  const formattedHost = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
  return `http://${formattedHost}:${port}`
}

export function closeTargetSafely(
  adapter: ShoulderTargetAdapter,
  sessionId: string,
  targetId: string
): Promise<void> {
  try {
    return Promise.resolve(adapter.closeTarget(sessionId, targetId)).catch(() => undefined)
  } catch {
    return Promise.resolve()
  }
}
