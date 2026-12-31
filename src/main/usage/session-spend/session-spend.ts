// What given agent sessions cost at list prices, read from their own transcripts, so it works with usage tracking off.
import { basename } from 'node:path'
import { stat } from 'node:fs/promises'
import type {
  SessionSpend,
  SessionSpendRequest
} from '../../../shared/backend/backend-service-constants'

export type PricedTurn = { at: number; costUsd: number | null; key: string | null }
export type SpendFileReader = (filePath: string) => Promise<PricedTurn[]>

const CACHED_FILES = 200

/** Rereads a transcript only when it changed; a goal is measured every minute while it works. */
export function cachedSpendReader(read: SpendFileReader): SpendFileReader {
  const cache = new Map<string, { version: string; turns: PricedTurn[] }>()
  return async (filePath) => {
    const { size, mtimeMs } = await stat(filePath)
    const version = `${size}:${mtimeMs}`
    const cached = cache.get(filePath)
    if (cached?.version === version) {
      return cached.turns
    }
    const turns = await read(filePath)
    cache.delete(filePath)
    cache.set(filePath, { version, turns })
    if (cache.size > CACHED_FILES) {
      cache.delete(cache.keys().next().value ?? '')
    }
    return turns
  }
}

/** One answer per session asked for. A response copied into several files counts once. */
export async function sessionSpend(
  sessions: SessionSpendRequest['sessions'],
  filesOf: (sessionId: string) => readonly string[],
  read: SpendFileReader
): Promise<SessionSpend[]> {
  const counted = new Set<string>()
  const answers: SessionSpend[] = []
  for (const { id, from, to } of sessions) {
    const files = filesOf(id)
    const answer: SessionSpend = { found: files.length > 0, costUsd: 0, unpriced: false }
    for (const filePath of files) {
      for (const { at, costUsd, key } of await read(filePath)) {
        if (!(at >= from && at <= (to ?? Infinity)) || (key && counted.has(key))) {
          continue
        }
        if (key) {
          counted.add(key)
        }
        if (costUsd === null) {
          answer.unpriced = true
        } else {
          answer.costUsd += costUsd
        }
      }
    }
    answers.push(answer)
  }
  return answers
}

/** The session's own transcript and those of its subagents, kept in a folder named after it. */
export function claudeSessionFiles(files: readonly string[], sessionId: string): string[] {
  return files.filter(
    (filePath) =>
      basename(filePath, '.jsonl') === sessionId || filePath.split(/[\\/]/).includes(sessionId)
  )
}

/** The thread's own rollout, and every thread it or its subagents started. */
export function codexSessionFiles(
  files: readonly string[],
  parents: ReadonlyMap<string, string>,
  threadId: string
): string[] {
  const threadOf = (filePath: string): string => basename(filePath, '.jsonl').slice(-36)
  const wanted = new Set([threadId])
  for (let grew = true; grew;) {
    grew = false
    for (const [child, parent] of parents) {
      if (wanted.has(parent) && !wanted.has(child)) {
        wanted.add(child)
        grew = true
      }
    }
  }
  return files.filter((filePath) => wanted.has(threadOf(filePath)))
}
