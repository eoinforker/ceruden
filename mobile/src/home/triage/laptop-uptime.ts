import {
  decodeUptimeSample,
  HOURS_PER_DAY,
  isSafeBucket,
  MAX_FUTURE_SKEW_HOURS,
  maxBucketIn,
  oldestBucketFor,
  parseStoredHosts,
  pruneBuckets,
  resolveFiniteOption,
  serializeUptimeHosts,
  toHourBucket,
  UPTIME_WINDOW_DAYS,
  UPTIME_WINDOW_HOURS,
  type HostRecord
} from './laptop-uptime-codec'
import { readStorageSafely, TRIAGE_STORAGE_VERSION } from './thread-triage-codec'
import type { TriageStorageAdapter } from './thread-triage-types'

export { HOURS_PER_DAY, UPTIME_WINDOW_DAYS }

export const DEFAULT_LAPTOP_UPTIME_KEY = 'ceruden:hostUptime:v1'
export const MIN_UPTIME_OBSERVED_HOURS = 24
export const OFTEN_OFFLINE_HOURS_PER_DAY = 22

export type HostUptimeSummary = Readonly<{
  hostId: string
  observedHours: number
  onlineHours: number
  averageOnlineHoursPerDay: number
  oftenOffline: boolean
}>

export type OfflineAlertContext = Readonly<{
  otherHostOnline: boolean
  now: number
}>

export type LaptopUptimeTrackerOptions = Readonly<{
  storage?: TriageStorageAdapter
  storageKey?: string
  minObservedHours?: number
  thresholdHoursPerDay?: number
}>

export type LaptopUptimeTracker = Readonly<{
  recordHeartbeat: (hostId: string, online: boolean, now: number) => void
  getHostUptime: (hostId: string, now: number) => HostUptimeSummary
  isOftenOffline: (hostId: string, now: number) => boolean
  shouldSuppressOfflineAlert: (hostId: string, context: OfflineAlertContext) => boolean
  hydrate: () => Promise<void>
  persist: () => Promise<void>
}>

function emptySummary(hostId: string): HostUptimeSummary {
  return {
    hostId,
    observedHours: 0,
    onlineHours: 0,
    averageOnlineHoursPerDay: 0,
    oftenOffline: false
  }
}

export function createLaptopUptimeTracker(
  options: LaptopUptimeTrackerOptions = {}
): LaptopUptimeTracker {
  const { storage, storageKey = DEFAULT_LAPTOP_UPTIME_KEY } = options
  const minObservedHours = Math.max(
    1,
    Math.floor(resolveFiniteOption(options.minObservedHours, MIN_UPTIME_OBSERVED_HOURS))
  )
  const thresholdHoursPerDay = resolveFiniteOption(
    options.thresholdHoursPerDay,
    OFTEN_OFFLINE_HOURS_PER_DAY
  )
  const hosts = new Map<string, HostRecord>()
  let writeTail: Promise<void> = Promise.resolve()

  const recordHeartbeat = (hostId: string, online: boolean, now: number): void => {
    if (!hostId || !Number.isFinite(now)) {
      return
    }
    const bucket = toHourBucket(now)
    const maxAllowedBucket = toHourBucket(Date.now()) + MAX_FUTURE_SKEW_HOURS
    if (!isSafeBucket(bucket) || bucket > maxAllowedBucket) {
      return
    }
    let record = hosts.get(hostId)
    if (!record) {
      record = { buckets: new Map() }
      hosts.set(hostId, record)
    }
    const existing = record.buckets.get(bucket)
    if (existing && now < existing.updatedAt) {
      return
    }
    record.buckets.set(bucket, { online, updatedAt: now, live: true })
    pruneBuckets(record, bucket)
  }

  const getHostUptime = (hostId: string, now: number): HostUptimeSummary => {
    const record = hosts.get(hostId)
    if (!record || !Number.isFinite(now)) {
      return emptySummary(hostId)
    }
    const currentBucket = toHourBucket(now)
    if (!isSafeBucket(currentBucket)) {
      return emptySummary(hostId)
    }
    const cutoff = oldestBucketFor(currentBucket)
    let observedHours = 0
    let onlineHours = 0
    for (const [bucket, sample] of record.buckets) {
      if (bucket >= cutoff && bucket <= currentBucket) {
        observedHours += 1
        if (sample.online) {
          onlineHours += 1
        }
      }
    }
    const averageOnlineHoursPerDay =
      observedHours > 0 ? (onlineHours / observedHours) * HOURS_PER_DAY : 0
    return {
      hostId,
      observedHours,
      onlineHours,
      averageOnlineHoursPerDay,
      oftenOffline:
        observedHours >= minObservedHours && averageOnlineHoursPerDay < thresholdHoursPerDay
    }
  }

  const hydrate = async (): Promise<void> => {
    const raw = await readStorageSafely(storage, storageKey)
    const maxAllowedBucket = toHourBucket(Date.now()) + MAX_FUTURE_SKEW_HOURS
    for (const item of parseStoredHosts(raw)) {
      if (typeof item !== 'object' || item === null) {
        continue
      }
      const hostId: unknown = Reflect.get(item, 'hostId')
      const samples: unknown = Reflect.get(item, 'samples')
      if (typeof hostId !== 'string' || hostId.length === 0 || !Array.isArray(samples)) {
        continue
      }
      const existingRecord = hosts.get(hostId)
      const record: HostRecord = existingRecord ?? { buckets: new Map() }
      for (const sample of samples) {
        const decoded = decodeUptimeSample(sample, maxAllowedBucket)
        if (!decoded) {
          continue
        }
        const current = record.buckets.get(decoded.bucket)
        if (current && (current.live || decoded.updatedAt < current.updatedAt)) {
          continue
        }
        record.buckets.set(decoded.bucket, {
          online: decoded.online,
          updatedAt: decoded.updatedAt,
          live: false
        })
      }
      if (record.buckets.size === 0) {
        hosts.delete(hostId)
        continue
      }
      if (record.buckets.size > UPTIME_WINDOW_HOURS) {
        pruneBuckets(record, maxBucketIn(record))
      }
      if (!existingRecord) {
        hosts.set(hostId, record)
      }
    }
  }

  const persist = (): Promise<void> => {
    if (!storage) {
      return Promise.resolve()
    }
    const task = async (): Promise<void> => {
      await storage.setItem(
        storageKey,
        JSON.stringify({ version: TRIAGE_STORAGE_VERSION, hosts: serializeUptimeHosts(hosts) })
      )
    }
    const run = writeTail.then(task, task).catch(() => {
      // Uptime learning is best-effort; storage failures must not surface as connection errors.
    })
    writeTail = run
    return run
  }

  return {
    recordHeartbeat,
    getHostUptime,
    isOftenOffline: (hostId, now) => getHostUptime(hostId, now).oftenOffline,
    shouldSuppressOfflineAlert: (hostId, context) =>
      context.otherHostOnline && getHostUptime(hostId, context.now).oftenOffline,
    hydrate,
    persist
  }
}
