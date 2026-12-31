// A project's memory: what was decided, what to know, and who is editing which files.
import { isRuntimePathAbsolute } from '../file-access/cross-platform-path'

export const PROJECT_MEMORY_KINDS = ['decision', 'note', 'claim'] as const
export type ProjectMemoryKind = (typeof PROJECT_MEMORY_KINDS)[number]

export const PROJECT_MEMORY_LIMITS = {
  text: 2_000,
  topic: 60,
  files: 20,
  path: 512,
  records: 500,
  claimMinutes: 24 * 60
} as const
export const DEFAULT_CLAIM_MINUTES = 60

const DAY_MS = 86_400_000
const ENDED_CLAIM_KEEP_MS = DAY_MS
// Long enough for a computer that was away to hear of a removal before the record could come back.
const REMOVED_KEEP_MS = 180 * DAY_MS

export type ProjectMemoryAuthor = {
  kind: 'person' | 'agent'
  name: string
  /** The chat or terminal that wrote it. */
  chat?: string
  workspace?: string
}

export type ProjectMemoryRecord = {
  id: string
  kind: ProjectMemoryKind
  topic?: string
  text: string
  files: string[]
  by: ProjectMemoryAuthor
  at: number
  endsAt?: number
  endedAt?: number
  /** Kept without its words, so the removal reaches other computers. */
  removedAt?: number
  /** Written on another computer. */
  elsewhere?: true
}

/** "API errors" and "api-errors" are one topic. Letters and digits only: it is shown to agents. */
export function memoryTopic(raw: string): string {
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, '-')
    .slice(0, PROJECT_MEMORY_LIMITS.topic)
    .replaceAll(/^-+|-+$/g, '')
}

/** A path inside the project with forward slashes; null for anything that leaves it. */
export function memoryPath(raw: string): string | null {
  if (isRuntimePathAbsolute(raw) || /\p{Cc}/u.test(raw)) {
    return null
  }
  const parts: string[] = []
  for (const part of raw.split(/[\\/]/)) {
    if (part === '..') {
      if (parts.pop() === undefined) {
        return null
      }
    } else if (part !== '' && part !== '.') {
      parts.push(part)
    }
  }
  const path = parts.join('/')
  return path === '' || path.length > PROJECT_MEMORY_LIMITS.path ? null : path
}

/** The same file, or one is a folder holding the other. */
export function memoryPathsMeet(left: string, right: string): boolean {
  const [a, b] = [left.toLowerCase(), right.toLowerCase()]
  return a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`)
}

export function isLiveClaim(record: ProjectMemoryRecord, now: number): boolean {
  return (
    record.kind === 'claim' &&
    record.removedAt === undefined &&
    record.endedAt === undefined &&
    (record.endsAt ?? 0) > now
  )
}

const newestFirst = (a: ProjectMemoryRecord, b: ProjectMemoryRecord): number =>
  b.at - a.at || (a.id < b.id ? 1 : -1)

/** The newest decision on each topic stands; removing it does not bring back the one before. */
export function currentDecisions(records: readonly ProjectMemoryRecord[]): ProjectMemoryRecord[] {
  const seen = new Set<string>()
  return records
    .filter((record) => record.kind === 'decision')
    .sort(newestFirst)
    .filter((record) => {
      const topic = record.topic ?? record.id
      const first = !seen.has(topic)
      seen.add(topic)
      return first && record.removedAt === undefined
    })
}

export type ProjectMemoryQuery = {
  kind?: ProjectMemoryKind
  topic?: string
  file?: string
  words?: string
  /** Replaced decisions and finished claims too. */
  history?: boolean
}

export function findMemory(
  records: readonly ProjectMemoryRecord[],
  query: ProjectMemoryQuery,
  now: number
): ProjectMemoryRecord[] {
  const current = new Set(currentDecisions(records))
  const topic = query.topic === undefined ? undefined : memoryTopic(query.topic)
  const file = query.file
  const words = (query.words?.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).slice(0, 40)
  return records
    .filter(
      (record) =>
        record.removedAt === undefined &&
        (query.kind === undefined || record.kind === query.kind) &&
        (topic === undefined || record.topic === topic) &&
        (file === undefined || record.files.some((path) => memoryPathsMeet(path, file))) &&
        (query.history === true ||
          record.kind === 'note' ||
          current.has(record) ||
          isLiveClaim(record, now))
    )
    .map((record) => {
      const hay = [record.topic ?? '', record.text, ...record.files].join(' ').toLowerCase()
      return { record, score: words.filter((word) => hay.includes(word)).length }
    })
    .filter(({ score }) => words.length === 0 || score > 0)
    .sort((a, b) => b.score - a.score || newestFirst(a.record, b.record))
    .map(({ record }) => record)
}

export function removedMemory(record: ProjectMemoryRecord, at: number): ProjectMemoryRecord {
  const { id, kind, topic, by } = record
  return {
    id,
    kind,
    ...(topic === undefined ? {} : { topic }),
    text: '',
    files: [],
    by: { kind: by.kind, name: '' },
    at: record.at,
    removedAt: Math.min(at, record.removedAt ?? at)
  }
}

const least = (a?: number, b?: number): number | undefined =>
  a === undefined ? b : b === undefined ? a : Math.min(a, b)
const most = (a?: number, b?: number): number | undefined =>
  a === undefined ? b : b === undefined ? a : Math.max(a, b)

function mergeOne(own: ProjectMemoryRecord, other: ProjectMemoryRecord): ProjectMemoryRecord {
  const removedAt = least(own.removedAt, other.removedAt)
  if (removedAt !== undefined) {
    return removedMemory(own, removedAt)
  }
  const endsAt = most(own.endsAt, other.endsAt)
  const endedAt = least(own.endedAt, other.endedAt)
  return {
    ...own,
    ...(endsAt === undefined ? {} : { endsAt }),
    ...(endedAt === undefined ? {} : { endedAt })
  }
}

/** Two computers that swap records end with the same ones, whichever order they arrive in. */
export function mergeMemory(
  own: readonly ProjectMemoryRecord[],
  other: readonly ProjectMemoryRecord[],
  now: number
): ProjectMemoryRecord[] {
  const byId = new Map(own.map((record) => [record.id, record]))
  for (const record of other) {
    const known = byId.get(record.id)
    byId.set(record.id, known ? mergeOne(known, record) : record)
  }
  return [...byId.values()].filter((record) => {
    if (record.removedAt !== undefined) {
      return record.removedAt > now - REMOVED_KEEP_MS
    }
    const over = record.endedAt ?? record.endsAt
    return record.kind !== 'claim' || over === undefined || over > now - ENDED_CLAIM_KEEP_MS
  })
}
