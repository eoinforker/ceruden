// The few Stripe calls a subscription needs, without their SDK.
import { readRecord, readString } from './http'

const SIGNATURE_TOLERANCE_SECONDS = 300

export class StripeError extends Error {
  constructor(
    path: string,
    readonly status: number
  ) {
    super(`Stripe ${path} failed with ${status}`)
  }
}

export async function callStripe(
  secretKey: string,
  path: string,
  form?: Record<string, string>,
  idempotencyKey?: string
): Promise<Record<string, unknown>> {
  const response = await fetch(`https://api.stripe.com/v1${path}`, {
    method: form ? 'POST' : 'GET',
    headers: {
      authorization: `Bearer ${secretKey}`,
      ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
      ...(idempotencyKey ? { 'idempotency-key': idempotencyKey } : {})
    },
    ...(form ? { body: new URLSearchParams(form).toString() } : {}),
    signal: AbortSignal.timeout(20_000)
  })
  const body = readRecord(await response.json().catch(() => null))
  if (!response.ok) {
    throw new StripeError(path, response.status)
  }
  return body
}

export type StripeSubscription = {
  id: string
  customerId: string
  userId: string
  itemId: string
  priceId: string
  seats: number
  isPaid: boolean
  periodStart: number
  periodEnd: number
}

export function readSubscription(body: Record<string, unknown>): StripeSubscription {
  const items = readRecord(body.items).data
  const item = readRecord(Array.isArray(items) ? items[0] : null)
  // Newer Stripe API versions keep the period on the item, older ones on the subscription.
  const seconds = (key: string): number => Number(item[key] ?? body[key] ?? 0) * 1000
  return {
    id: readString(body, 'id'),
    customerId: readString(body, 'customer'),
    userId: readString(readRecord(body.metadata), 'user_id'),
    itemId: readString(item, 'id'),
    seats: Math.max(1, Number(item.quantity) || 1),
    priceId: readString(readRecord(item.price), 'id'),
    isPaid: body.status === 'active',
    periodStart: seconds('current_period_start'),
    periodEnd: seconds('current_period_end')
  }
}

export async function isStripeSignatureValid(
  payload: string,
  header: string,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000)
): Promise<boolean> {
  const parts = header.split(',').map((part) => part.trim().split('='))
  const timestamp = parts.find(([key]) => key === 't')?.[1] ?? ''
  if (
    !/^\d+$/.test(timestamp) ||
    Math.abs(nowSeconds - Number(timestamp)) > SIGNATURE_TOLERANCE_SECONDS
  ) {
    return false
  }
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['verify']
  )
  const signed = new TextEncoder().encode(`${timestamp}.${payload}`)
  const checks = parts
    .filter(([name, value]) => name === 'v1' && /^[0-9a-f]{64}$/.test(value ?? ''))
    .map(([, value]) => crypto.subtle.verify('HMAC', key, fromHex(value), signed))
  return (await Promise.all(checks)).includes(true)
}

function fromHex(hex: string): Uint8Array {
  return Uint8Array.from({ length: hex.length / 2 }, (_, index) =>
    Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16)
  )
}
