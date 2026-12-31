// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import { scrubSecurityLine } from '../security-hygiene/scrub-and-guards'
import type { LocalRunnerId } from './catalog'
import { MAX_PROBED_RUNNER_MODELS, stripControlChars } from './validation'

export function extractProbedModels(runnerId: LocalRunnerId, payload: unknown): string[] {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return []
  }
  const obj = payload as Record<string, unknown>
  const rawList = runnerId === 'ollama' ? obj.models : obj.data
  if (!Array.isArray(rawList)) {
    return []
  }
  const fieldName = runnerId === 'ollama' ? 'name' : 'id'
  const seen = new Set<string>()
  const models: string[] = []
  for (const entry of rawList) {
    if (models.length >= MAX_PROBED_RUNNER_MODELS) {
      break
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      continue
    }
    const candidate = (entry as Record<string, unknown>)[fieldName]
    if (typeof candidate !== 'string') {
      continue
    }
    if (scrubSecurityLine(candidate, 160) === '[redacted]') {
      continue
    }
    const cleaned = stripControlChars(candidate.replace(/[\r\n\u2028\u2029]+/g, ' '))
      .replace(/\s+/g, ' ')
      .trim()
    if (!cleaned) {
      continue
    }
    const scrubbed = scrubSecurityLine(cleaned, 160)
    if (!scrubbed || scrubbed === '[redacted]' || seen.has(scrubbed)) {
      continue
    }
    seen.add(scrubbed)
    models.push(scrubbed)
  }
  return models
}

export async function readBoundedResponseJson(
  response: Response,
  maxBytes: number
): Promise<unknown> {
  const contentLength = response.headers?.get?.('content-length')
  if (contentLength) {
    const declared = Number(contentLength)
    if (Number.isFinite(declared) && declared > maxBytes) {
      await response.body?.cancel?.().catch(() => {})
      throw new Error(`Probe response exceeded ${maxBytes} bytes`)
    }
  }
  if (!response.body || typeof response.body.getReader !== 'function') {
    if (typeof response.text === 'function') {
      const text = await response.text()
      if (Buffer.byteLength(text, 'utf8') > maxBytes) {
        throw new Error(`Probe response exceeded ${maxBytes} bytes`)
      }
      return JSON.parse(text) as unknown
    }
    if (typeof response.json === 'function') {
      return (await response.json()) as unknown
    }
    throw new Error('Response body unavailable')
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder('utf-8', { fatal: false })
  let totalBytes = 0
  let text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        break
      }
      if (!value) {
        continue
      }
      totalBytes += value.byteLength
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {})
        throw new Error(`Probe response exceeded ${maxBytes} bytes`)
      }
      text += decoder.decode(value, { stream: true })
    }
    text += decoder.decode()
  } finally {
    reader.releaseLock()
  }
  return JSON.parse(text) as unknown
}
