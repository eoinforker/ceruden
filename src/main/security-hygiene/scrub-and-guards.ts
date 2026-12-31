// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import {
  normalizeSecretScrubInput,
  scrubDesignText,
  sliceSurrogateSafe
} from '../design-audit/privacy-scrub'
import { FORBIDDEN_KEYS } from './contracts'

export function scrubSecurityLine(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') {
    return ''
  }
  const flattened = normalizeSecretScrubInput(raw)
    .replace(/\r?\n|\r/g, ' ')
    .replace(/\s+/g, ' ')
  return scrubDesignText(flattened, maxLen)
}

export function scrubSecurityBlock(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') {
    return ''
  }
  const normalized = normalizeSecretScrubInput(raw).replace(/\r\n?/g, '\n')
  const lines = normalized.split('\n')
  const out: string[] = []
  let inPem = false
  for (const line of lines) {
    if (/-----begin\b/i.test(line)) {
      inPem = true
      out.push('[redacted]')
      continue
    }
    if (inPem) {
      if (/-----end\b/i.test(line)) {
        inPem = false
      }
      continue
    }
    const trimmed = line.trim()
    if (!trimmed) {
      if (out.length > 0 && out.at(-1) !== '') {
        out.push('')
      }
      continue
    }
    const scrubbed = scrubDesignText(trimmed, Math.min(maxLen, 1000))
    out.push(scrubbed)
  }
  const joined = out.join('\n').trim()
  if (!joined) {
    return ''
  }
  return joined.length <= maxLen
    ? joined
    : `${sliceSurrogateSafe(joined, maxLen).trimEnd()} (truncated)`
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false
  }
  const proto = Object.getPrototypeOf(value)
  return proto === Object.prototype || proto === null
}

export function ownProp(obj: Record<string, unknown>, key: string): unknown {
  if (FORBIDDEN_KEYS.has(key)) {
    return undefined
  }
  return Object.hasOwn(obj, key) ? obj[key] : undefined
}

export function ownRecord(
  obj: Record<string, unknown>,
  key: string
): Record<string, unknown> | undefined {
  const value = ownProp(obj, key)
  return isPlainRecord(value) ? value : undefined
}

export function ownString(obj: Record<string, unknown>, key: string): string | undefined {
  const value = ownProp(obj, key)
  return typeof value === 'string' ? value : undefined
}

export function ownPositiveInt(obj: Record<string, unknown>, key: string): number | undefined {
  const value = ownProp(obj, key)
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return undefined
  }
  const floored = Math.floor(value)
  return floored >= 1 ? floored : undefined
}

export function isPathWithin(candidate: string, root: string): boolean {
  if (candidate === root) {
    return true
  }
  const prefix = root.endsWith(path.sep) ? root : `${root}${path.sep}`
  return candidate.startsWith(prefix)
}

export function toPosixRelative(root: string, filePath: string): string {
  return (path.relative(root, filePath) || path.basename(filePath)).split(path.sep).join('/')
}

export async function resolveCanonical(target: string): Promise<string> {
  const resolved = path.resolve(target)
  return await fs.realpath(resolved).catch(() => resolved)
}
