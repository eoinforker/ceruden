import { parseVersionedArray } from './thread-triage-codec'

export const HOUR_MS = 60 * 60_000
export const UPTIME_WINDOW_DAYS = 14
export const HOURS_PER_DAY = 24
export const UPTIME_WINDOW_HOURS = UPTIME_WINDOW_DAYS * HOURS_PER_DAY
export const MAX_FUTURE_SKEW_HOURS = HOURS_PER_DAY

const MAX_SAFE_BUCKET = Math.floor(Number.MAX_SAFE_INTEGER / HOUR_MS) - UPTIME_WINDOW_HOURS

export type BucketSample = {
  online: boolean
  updatedAt: number
  live: boolean
}

export type HostRecord = {
  buckets: Map<number, BucketSample>
}

export type DecodedUptimeSample = Readonly<{
  bucket: number
  online: boolean
  updatedAt: number
}>

export type SerializedHostUptime = Readonly<{
  hostId: string
  samples: readonly (readonly [number, boolean, number])[]
}>

export function toHourBucket(timestampMs: number): number {
  return Math.floor(timestampMs / HOUR_MS)
}

export function isSafeBucket(bucket: number): boolean {
  return Number.isSafeInteger(bucket) && Math.abs(bucket) <= MAX_SAFE_BUCKET
}

export function oldestBucketFor(referenceBucket: number): number {
  return referenceBucket - UPTIME_WINDOW_HOURS + 1
}

export function resolveFiniteOption(value: number | undefined, fallback: number): number {
  const candidate = value ?? fallback
  return Number.isFinite(candidate) ? candidate : fallback
}

export function pruneBuckets(record: HostRecord, referenceBucket: number): void {
  if (record.buckets.size <= UPTIME_WINDOW_HOURS) {
    return
  }
  const cutoff = oldestBucketFor(referenceBucket)
  const older: number[] = []
  const future: number[] = []
  for (const bucket of record.buckets.keys()) {
    if (bucket < cutoff) {
      older.push(bucket)
    } else if (bucket > referenceBucket) {
      future.push(bucket)
    }
  }
  older.sort((left, right) => left - right)
  for (const bucket of older) {
    if (record.buckets.size <= UPTIME_WINDOW_HOURS) {
      return
    }
    record.buckets.delete(bucket)
  }
  future.sort((left, right) => right - left)
  for (const bucket of future) {
    if (record.buckets.size <= UPTIME_WINDOW_HOURS) {
      return
    }
    record.buckets.delete(bucket)
  }
}

export function maxBucketIn(record: HostRecord): number {
  let maxBucket = Number.NEGATIVE_INFINITY
  for (const bucket of record.buckets.keys()) {
    if (bucket > maxBucket) {
      maxBucket = bucket
    }
  }
  return maxBucket
}

export function decodeUptimeSample(
  sample: unknown,
  maxAllowedBucket: number
): DecodedUptimeSample | null {
  if (!Array.isArray(sample) || (sample.length !== 2 && sample.length !== 3)) {
    return null
  }
  const bucket: unknown = sample[0]
  const online: unknown = sample[1]
  if (
    typeof bucket !== 'number' ||
    !isSafeBucket(bucket) ||
    bucket > maxAllowedBucket ||
    typeof online !== 'boolean'
  ) {
    return null
  }
  if (sample.length === 2) {
    return { bucket, online, updatedAt: bucket * HOUR_MS }
  }
  const updatedAt: unknown = sample[2]
  if (
    typeof updatedAt !== 'number' ||
    !Number.isFinite(updatedAt) ||
    toHourBucket(updatedAt) !== bucket
  ) {
    return null
  }
  return { bucket, online, updatedAt }
}

export function parseStoredHosts(raw: string | null): unknown[] {
  return parseVersionedArray(raw, 'hosts')
}

export function serializeUptimeHosts(
  hosts: ReadonlyMap<string, HostRecord>
): SerializedHostUptime[] {
  return Array.from(hosts.entries())
    .filter(([, record]) => record.buckets.size > 0)
    .map(([hostId, record]) => ({
      hostId,
      samples: Array.from(record.buckets.entries())
        .sort((left, right) => left[0] - right[0])
        .map(([bucket, sample]) => [bucket, sample.online, sample.updatedAt] as const)
    }))
}
