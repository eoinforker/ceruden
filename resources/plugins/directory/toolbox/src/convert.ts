export type Result = { ok: true; text: string } | { ok: false; text: string }

const run = (work: () => string): Result => {
  try {
    return { ok: true, text: work() }
  } catch (error) {
    return { ok: false, text: error instanceof Error ? error.message : String(error) }
  }
}

const toBytes = (base64: string): Uint8Array => {
  const plain = base64.trim().replaceAll('-', '+').replaceAll('_', '/')
  return Uint8Array.from(atob(plain), (char) => char.charCodeAt(0))
}
const decodeText = (base64: string): string =>
  new TextDecoder('utf-8', { fatal: true }).decode(toBytes(base64))
const encodeText = (text: string): string =>
  btoa(Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join(''))

export const formatJson = (text: string): Result =>
  run(() => JSON.stringify(JSON.parse(text), null, 2))
export const minifyJson = (text: string): Result => run(() => JSON.stringify(JSON.parse(text)))

export function readJwt(token: string): Result {
  return run(() => {
    const parts = token.trim().split('.')
    if (parts.length !== 3) {
      throw new Error('A JWT has three parts split by dots.')
    }
    const [header, payload] = parts.slice(0, 2).map((part) => JSON.parse(decodeText(part ?? '')))
    return JSON.stringify({ header, payload }, null, 2)
  })
}

export function jwtExpiry(token: string): number | null {
  const parsed = readJwt(token)
  const exp: unknown = parsed.ok ? JSON.parse(parsed.text).payload?.exp : null
  return typeof exp === 'number' ? exp * 1000 : null
}

export const CODECS: Record<string, { label: string; convert: (text: string) => Result }> = {
  'base64-encode': { label: 'To Base64', convert: (text) => run(() => encodeText(text)) },
  'base64-decode': { label: 'From Base64', convert: (text) => run(() => decodeText(text)) },
  'url-encode': { label: 'To URL', convert: (text) => run(() => encodeURIComponent(text)) },
  'url-decode': { label: 'From URL', convert: (text) => run(() => decodeURIComponent(text)) }
}

export function readTime(text: string): Date | null {
  const trimmed = text.trim()
  if (!trimmed) {
    return null
  }
  // Ten digits is seconds, thirteen is milliseconds.
  const date = /^\d+$/.test(trimmed)
    ? new Date(Number(trimmed) * (trimmed.length <= 10 ? 1000 : 1))
    : new Date(trimmed)
  return Number.isNaN(date.getTime()) ? null : date
}

function luminance(hex: string): number | null {
  const short = /^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(hex.trim())
  const long = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex.trim())
  const pairs = short ? short.slice(1).map((digit) => digit + digit) : long?.slice(1)
  if (!pairs) {
    return null
  }
  const [r = 0, g = 0, b = 0] = pairs.map((pair) => {
    const value = Number.parseInt(pair, 16) / 255
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrast(first: string, second: string): number | null {
  const a = luminance(first)
  const b = luminance(second)
  if (a === null || b === null) {
    return null
  }
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}
