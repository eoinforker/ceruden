import type { SnoozePreset, SnoozeTimeOptions } from './thread-triage-types'

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const MORNING_HOUR = 9
const MAX_DATE_MS = 8_640_000_000_000_000
const MAX_UTC_OFFSET_MINUTES = 840
const MAX_FORMATTER_CACHE_SIZE = 64
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

const formatterCache = new Map<string, Intl.DateTimeFormat>()

function assertValidTimestamp(value: number, label: string): number {
  if (!Number.isFinite(value) || Math.abs(value) > MAX_DATE_MS) {
    throw new RangeError(`${label} must be within JS Date bounds`)
  }
  return value
}

function utcMs(
  year: number,
  monthIndex: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0
): number {
  // Use setUTCFullYear so years 0..99 are not shifted to 1900..1999.
  const date = new Date(0)
  date.setUTCFullYear(year, monthIndex, day)
  date.setUTCHours(hour, minute, second, 0)
  return date.getTime()
}

function getZoneFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone)
  if (cached) {
    return cached
  }
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23'
  })
  if (formatterCache.size >= MAX_FORMATTER_CACHE_SIZE) {
    const oldest = formatterCache.keys().next().value
    if (oldest !== undefined) {
      formatterCache.delete(oldest)
    }
  }
  formatterCache.set(timeZone, formatter)
  return formatter
}

function readZoneParts(instantMs: number, timeZone: string) {
  const parts = getZoneFormatter(timeZone).formatToParts(new Date(instantMs))
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? ''
  return {
    year: Number(pick('year')),
    month: Number(pick('month')),
    day: Number(pick('day')),
    weekday: Math.max(0, WEEKDAYS.indexOf(pick('weekday'))),
    hour: Number(pick('hour')) % 24,
    minute: Number(pick('minute')),
    second: Number(pick('second'))
  }
}

function zoneOffsetMs(instantMs: number, timeZone: string): number {
  assertValidTimestamp(instantMs, 'snooze timestamp')
  const parts = readZoneParts(instantMs, timeZone)
  return (
    utcMs(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second) -
    Math.floor(instantMs / 1000) * 1000
  )
}

const daysToAdd = (preset: 'tomorrow-morning' | 'next-week', weekday: number) =>
  preset === 'tomorrow-morning' ? 1 : (8 - weekday) % 7 || 7

function resolveZonedMorning(
  preset: 'tomorrow-morning' | 'next-week',
  now: number,
  timeZone: string
): number {
  const start = readZoneParts(now, timeZone)
  let add = daysToAdd(preset, start.weekday)
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const targetDay = utcMs(start.year, start.month - 1, start.day + add)
    const guess = assertValidTimestamp(
      utcMs(start.year, start.month - 1, start.day + add, MORNING_HOUR),
      'snooze timestamp'
    )
    // Two-pass offset refinement handles DST transitions between UTC guess and local 09:00.
    const firstOffset = zoneOffsetMs(guess, timeZone)
    const refined = guess - firstOffset
    const secondOffset = zoneOffsetMs(refined, timeZone)
    const result = assertValidTimestamp(guess - secondOffset, 'snooze timestamp')
    if (result > now) {
      if (firstOffset === secondOffset) {
        return result
      }
      const resolved = readZoneParts(result, timeZone)
      if (utcMs(resolved.year, resolved.month - 1, resolved.day) >= targetDay) {
        return result
      }
    }
    // Advance past a skipped calendar date (e.g. Pacific/Apia dateline transition).
    add += 1
  }
  throw new RangeError('unable to resolve a future snooze timestamp')
}

export function resolveSnoozeUntil(
  preset: SnoozePreset,
  now: number,
  customMs?: number,
  options?: SnoozeTimeOptions
): number {
  assertValidTimestamp(now, 'now')
  if (preset === '1h' || preset === '3h') {
    return assertValidTimestamp(now + (preset === '1h' ? HOUR_MS : 3 * HOUR_MS), 'snooze timestamp')
  }
  if (preset === 'custom') {
    if (
      typeof customMs !== 'number' ||
      !Number.isFinite(customMs) ||
      Math.abs(customMs) > MAX_DATE_MS ||
      customMs <= now
    ) {
      throw new RangeError('custom snooze timestamp must be within JS Date bounds after now')
    }
    return customMs
  }
  if (options?.utcOffsetMinutes !== undefined) {
    if (
      !Number.isFinite(options.utcOffsetMinutes) ||
      Math.abs(options.utcOffsetMinutes) > MAX_UTC_OFFSET_MINUTES
    ) {
      throw new RangeError('utcOffsetMinutes must be within [-840, 840]')
    }
    const offsetMs = options.utcOffsetMinutes * MINUTE_MS
    const shifted = new Date(now + offsetMs)
    const add = daysToAdd(preset, shifted.getUTCDay())
    const target = utcMs(
      shifted.getUTCFullYear(),
      shifted.getUTCMonth(),
      shifted.getUTCDate() + add,
      MORNING_HOUR
    )
    return assertValidTimestamp(target - offsetMs, 'snooze timestamp')
  }
  if (options?.timeZone !== undefined) {
    return resolveZonedMorning(preset, now, options.timeZone)
  }
  const local = new Date(now)
  const add = daysToAdd(preset, local.getDay())
  const target = new Date(0)
  target.setHours(0, 0, 0, 0)
  target.setFullYear(local.getFullYear(), local.getMonth(), local.getDate() + add)
  target.setHours(MORNING_HOUR, 0, 0, 0)
  return assertValidTimestamp(target.getTime(), 'snooze timestamp')
}
