// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import { scrubSecurityLine } from '../security-hygiene/scrub-and-guards'
import { joinPrefix } from '../security-hygiene/token-prefix'
import {
  LOCAL_RUNNERS,
  LOCAL_MODEL_ROLES,
  type LocalRunnerSpec,
  type LocalRunnerId,
  type LocalModelRole
} from './catalog'

export const LOCAL_RUNNER_MAP = new Map<string, LocalRunnerSpec>(
  LOCAL_RUNNERS.map((spec) => [spec.id, spec])
)
export const VALID_LOCAL_MODEL_ROLES = new Set<string>(LOCAL_MODEL_ROLES)

export const DEFAULT_LOCAL_RUNNER_PROBE_TIMEOUT_MS = 500
export const MIN_LOCAL_RUNNER_PROBE_TIMEOUT_MS = 10
export const MAX_LOCAL_RUNNER_PROBE_TIMEOUT_MS = 15_000
export const MAX_PROBED_RUNNER_MODELS = 50
export const MAX_LOCAL_RUNNER_PROBE_BYTES = 1024 * 1024
export const LOOPBACK_REQUIRED_ERROR = 'Loopback base URL required for live probing'

export const DEFAULT_RUNNER_CONTEXT_WINDOW = 65_536
export const MIN_RUNNER_CONTEXT_WINDOW = 1_024
export const MAX_RUNNER_CONTEXT_WINDOW = 2_000_000
export const DEFAULT_RUNNER_MAX_TOKENS = 16_384
export const MIN_RUNNER_MAX_TOKENS = 256
export const MAX_RUNNER_MAX_TOKENS = 262_144

export const DEFAULT_GPU_NOTEBOOK_MIN_VRAM_GB = 20
export const MIN_GPU_NOTEBOOK_VRAM_GB = 4
export const MAX_GPU_NOTEBOOK_VRAM_GB = 160
export const NOTEBOOK_MODEL_PLACEHOLDER = '<your-model-id>'
export const NOTEBOOK_YAML_SENTINEL_MODEL_ID = 'your-model-id'

export const LOCAL_RUNNER_PROVIDER_ID_RE = /^[a-z0-9][a-z0-9_-]{0,39}$/
export const LOCAL_RUNNER_MODEL_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:/@-]{0,127}$/
export const NOTEBOOK_MODEL_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:/-]{0,127}$/
export const LOCAL_RUNNER_ENV_VAR_RE = /^[A-Z][A-Z0-9_]{1,63}$/
export const AWS_ACCESS_KEY_ID_RE = new RegExp(
  `^(?:${joinPrefix('AK', 'IA')}|${joinPrefix('AS', 'IA')})[0-9A-Z]{16}$`
)
export const YAML_AMBIGUOUS_SCALAR_RE =
  /^(?:true|false|yes|no|on|off|null|~|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|0x[0-9a-fA-F]+|0o[0-7]+|[+-]?\.(?:inf|nan)|\d{4}-\d{2}-\d{2}(?:[tT ]\d{2}:\d{2}:\d{2}.*)?|\d+(?::\d+)+)$/i
export const FORBIDDEN_PROVIDER_KEYS = new Set(['constructor', 'prototype', '__proto__'])

export function isLocalRunnerId(value: unknown): value is LocalRunnerId {
  return typeof value === 'string' && LOCAL_RUNNER_MAP.has(value)
}

export function isLocalModelRole(value: unknown): value is LocalModelRole {
  return typeof value === 'string' && VALID_LOCAL_MODEL_ROLES.has(value)
}

export function findLocalRunnerSpec(id: string): LocalRunnerSpec | undefined {
  if (typeof id !== 'string') {
    return undefined
  }
  return LOCAL_RUNNER_MAP.get(id.trim().toLowerCase())
}

export function isLoopbackRunnerUrl(rawUrl: string): boolean {
  if (typeof rawUrl !== 'string' || hasAsciiControlChars(rawUrl)) {
    return false
  }
  const trimmed = rawUrl.trim()
  if (!trimmed || /\s/.test(trimmed) || trimmed.includes('\\')) {
    return false
  }
  const schemeMatch = /^(https?):\/\/([^/?#]+)/i.exec(trimmed)
  if (!schemeMatch) {
    return false
  }
  const rawAuthority = schemeMatch[2] ?? ''
  if (!rawAuthority || rawAuthority.includes('@') || rawAuthority.includes('\\')) {
    return false
  }

  let rawHost = rawAuthority
  let rawPort = ''
  if (rawAuthority.startsWith('[')) {
    const closeIdx = rawAuthority.indexOf(']')
    if (closeIdx === -1) {
      return false
    }
    rawHost = rawAuthority.slice(0, closeIdx + 1).toLowerCase()
    const remainder = rawAuthority.slice(closeIdx + 1)
    if (remainder) {
      if (!remainder.startsWith(':')) {
        return false
      }
      rawPort = remainder.slice(1)
      if (!/^\d+$/.test(rawPort)) {
        return false
      }
    }
  } else {
    const colonIdx = rawAuthority.indexOf(':')
    if (colonIdx !== -1) {
      rawHost = rawAuthority.slice(0, colonIdx).toLowerCase()
      rawPort = rawAuthority.slice(colonIdx + 1)
      if (!/^\d+$/.test(rawPort)) {
        return false
      }
    } else {
      rawHost = rawAuthority.toLowerCase()
    }
  }

  if (rawHost !== 'localhost' && rawHost !== '127.0.0.1' && rawHost !== '[::1]') {
    return false
  }
  if (rawPort) {
    const portNum = Number(rawPort)
    if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65_535) {
      return false
    }
  }

  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false
    }
    if (parsed.username || parsed.password) {
      return false
    }
    const host = parsed.hostname.toLowerCase()
    if (host !== 'localhost' && host !== '127.0.0.1' && host !== '::1' && host !== '[::1]') {
      return false
    }
    if (parsed.port) {
      const portNum = Number(parsed.port)
      if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65_535) {
        return false
      }
    }
    return true
  } catch {
    return false
  }
}

export function formatYamlSafeScalar(value: string): string {
  if (
    !value ||
    YAML_AMBIGUOUS_SCALAR_RE.test(value) ||
    value.endsWith(':') ||
    value.includes(': ') ||
    value.includes(' #') ||
    /^[-?:,[\]{}#&*!|>'"%@`\s]/.test(value) ||
    hasAsciiControlChars(value) ||
    /[\u2028\u2029"'\\\s]/.test(value)
  ) {
    return JSON.stringify(value)
  }
  return value
}

export function sanitizeLocalModelName(raw: unknown, fallbackModelId: string): string {
  if (typeof raw !== 'string') {
    return fallbackModelId
  }
  if (scrubSecurityLine(raw, 120) === '[redacted]') {
    return fallbackModelId
  }
  const singleLine = stripControlChars(raw.replace(/[\r\n\u2028\u2029]+/g, ' '))
    .replace(/\s+/g, ' ')
    .trim()
  if (!singleLine) {
    return fallbackModelId
  }
  const scrubbed = scrubSecurityLine(singleLine, 120)
  if (!scrubbed || scrubbed === '[redacted]') {
    return fallbackModelId
  }
  return scrubbed
}

export function safeInt(
  value: unknown,
  fallback: number,
  min = 0,
  max = Number.MAX_SAFE_INTEGER
): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return Math.floor(fallback)
  }
  return Math.floor(Math.min(max, Math.max(min, value)))
}

export function hasAsciiControlChars(raw: string): boolean {
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) {
      return true
    }
  }
  return false
}

export function stripControlChars(raw: string): string {
  let out = ''
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i)
    if (code >= 0x20 && code !== 0x7f) {
      out += raw[i]!
    }
  }
  return out
}

export function sanitizeLabel(raw: unknown, maxLen: number, fallback = ''): string {
  if (typeof raw !== 'string') {
    return fallback
  }
  const scrubbed = scrubSecurityLine(stripControlChars(raw), maxLen)
  return scrubbed || fallback
}
