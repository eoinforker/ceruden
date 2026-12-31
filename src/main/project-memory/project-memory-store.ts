// Each project's memory, one JSON file in ~/.ceruden/project-memory.
import { createHash, randomBytes } from 'node:crypto'
import { readFile, rename } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import {
  currentDecisions,
  DEFAULT_CLAIM_MINUTES,
  isLiveClaim,
  memoryPath,
  memoryPathsMeet,
  memoryTopic,
  mergeMemory,
  PROJECT_MEMORY_LIMITS,
  removedMemory,
  type ProjectMemoryAuthor,
  type ProjectMemoryKind,
  type ProjectMemoryRecord
} from '../../shared/project-memory/project-memory'
import { ProjectMemoryRecordSchema } from '../../shared/rpc-contract/project-memory/project-memory-params'
import type { ProjectMemoryAdded } from '../../shared/project-memory/project-memory-results'
import { writeAtomicStateFile } from '../telegram/telegram-state-file'

export type ProjectMemoryDraft = {
  kind: ProjectMemoryKind
  topic?: string
  text: string
  files?: readonly string[]
  replaces?: string
  minutes?: number
  by: ProjectMemoryAuthor
}

/** Drops what can't be read, so one bad record never hides the rest. */
export function readableMemory(raw: readonly unknown[]): ProjectMemoryRecord[] {
  return raw.flatMap((value) => {
    const { data } = ProjectMemoryRecordSchema.safeParse(value)
    const topicFits = data?.topic === undefined || memoryTopic(data.topic) === data.topic
    return data && topicFits && data.files.every((path) => memoryPath(path) === path) ? [data] : []
  })
}

const sameHolder = (left: ProjectMemoryAuthor, right: ProjectMemoryAuthor): boolean =>
  left.kind === right.kind && left.chat === right.chat && left.workspace === right.workspace

function filesOf(draft: ProjectMemoryDraft): string[] {
  return [
    ...new Set(
      (draft.files ?? []).map((file) => {
        const path = memoryPath(file)
        if (path === null) {
          throw new Error(`Not a path inside this project: ${file}`)
        }
        return path
      })
    )
  ]
}

export class ProjectMemoryStore {
  private writes: Promise<unknown> = Promise.resolve()

  constructor(
    private readonly dir: () => string = () => join(homedir(), '.ceruden', 'project-memory'),
    private readonly now: () => number = Date.now
  ) {}

  private file(project: string): string {
    return join(
      this.dir(),
      `${createHash('sha256').update(project).digest('hex').slice(0, 32)}.json`
    )
  }

  /** Read from disk each time: the app and a headless host on one computer share the files. */
  async read(project: string): Promise<ProjectMemoryRecord[]> {
    let text: string
    try {
      text = await readFile(this.file(project), 'utf8')
    } catch (error) {
      if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
        return []
      }
      throw error
    }
    try {
      const saved: unknown = JSON.parse(text)
      if (typeof saved === 'object' && saved !== null && 'records' in saved) {
        return Array.isArray(saved.records) ? readableMemory(saved.records) : []
      }
    } catch {
      // Set aside rather than overwritten by the next save.
      await rename(this.file(project), `${this.file(project)}.damaged-${this.now()}`)
    }
    return []
  }

  private change<T>(
    project: string,
    next: (records: ProjectMemoryRecord[], now: number) => [ProjectMemoryRecord[] | null, T]
  ): Promise<T> {
    const run = this.writes.then(async () => {
      const now = this.now()
      const [records, result] = next(await this.read(project), now)
      if (records) {
        const kept = mergeMemory(records, [], now)
        await writeAtomicStateFile(
          this.file(project),
          `${JSON.stringify({ project, records: kept }, null, 1)}\n`
        )
      }
      return result
    })
    this.writes = run.catch(() => undefined)
    return run
  }

  add(project: string, draft: ProjectMemoryDraft): Promise<ProjectMemoryAdded> {
    const files = filesOf(draft)
    const topic = draft.topic === undefined ? undefined : memoryTopic(draft.topic)
    if (draft.kind === 'decision' && !topic) {
      throw new Error('A decision needs a topic')
    }
    if (draft.kind === 'claim' ? files.length === 0 : draft.text === '') {
      throw new Error(draft.kind === 'claim' ? 'Name at least one file' : 'Write what to remember')
    }
    return this.change<ProjectMemoryAdded>(project, (records, now) => {
      const record: ProjectMemoryRecord = {
        id: randomBytes(4).toString('hex'),
        kind: draft.kind,
        ...(topic ? { topic } : {}),
        text: draft.text,
        files,
        by: draft.by,
        at: now
      }
      if (draft.kind === 'decision') {
        const standing = currentDecisions(records).find((other) => other.topic === topic)
        if (standing?.id !== draft.replaces) {
          return [
            null,
            { refused: standing ? 'decided' : 'gone', ...(standing ? { standing } : {}) }
          ]
        }
        // Another computer's clock may run ahead; the newest decision must still be this one.
        const latest = Math.max(
          0,
          ...records.filter((r) => r.kind === 'decision' && r.topic === topic).map((r) => r.at)
        )
        record.at = Math.max(now, latest + 1)
      }
      if (draft.kind === 'claim') {
        const live = records.filter(
          (other) =>
            isLiveClaim(other, now) &&
            other.files.some((path) => files.some((mine) => memoryPathsMeet(path, mine)))
        )
        const held = live.find((other) => !sameHolder(other.by, draft.by))
        if (held) {
          return [null, { refused: 'claimed', standing: held }]
        }
        record.endsAt = now + (draft.minutes ?? DEFAULT_CLAIM_MINUTES) * 60_000
        const own = new Set(live.map((other) => other.id))
        // One claim per holder and set of files: asking again extends it.
        record.files = [...new Set([...files, ...live.flatMap((other) => other.files)])].slice(
          0,
          PROJECT_MEMORY_LIMITS.files
        )
        return [
          [
            ...records.map((other) => (own.has(other.id) ? { ...other, endedAt: now } : other)),
            record
          ],
          { added: record }
        ]
      }
      if (
        records.filter((r) => r.removedAt === undefined).length >= PROJECT_MEMORY_LIMITS.records
      ) {
        return [null, { refused: 'full' }]
      }
      return [[...records, record], { added: record }]
    })
  }

  /** Ends one claim, or every claim this holder has. */
  end(project: string, which: { id?: string; by: ProjectMemoryAuthor }): Promise<number> {
    return this.change(project, (records, now) => {
      const ended = new Set(
        records
          .filter(
            (record) =>
              isLiveClaim(record, now) &&
              (which.id === undefined ? sameHolder(record.by, which.by) : record.id === which.id)
          )
          .map((record) => record.id)
      )
      return [
        ended.size > 0
          ? records.map((record) => (ended.has(record.id) ? { ...record, endedAt: now } : record))
          : null,
        ended.size
      ]
    })
  }

  /** An agent can't remove what the person wrote. */
  remove(
    project: string,
    id: string,
    by: 'person' | 'agent'
  ): Promise<'removed' | 'missing' | 'theirs'> {
    return this.change(project, (records, now) => {
      const found = records.find((record) => record.id === id && record.removedAt === undefined)
      if (!found) {
        return [null, 'missing']
      }
      if (by === 'agent' && found.by.kind === 'person') {
        return [null, 'theirs']
      }
      return [records.map((r) => (r.id === id ? removedMemory(r, now) : r)), 'removed']
    })
  }

  /** Takes in another computer's records; true when any was news here. */
  merge(project: string, incoming: readonly unknown[]): Promise<boolean> {
    const other = readableMemory(incoming).map((r) => ({ ...r, elsewhere: true as const }))
    return this.change(project, (records, now) => {
      const merged = mergeMemory(records, other, now).slice(-PROJECT_MEMORY_LIMITS.records * 4)
      const changed = JSON.stringify(merged) !== JSON.stringify(mergeMemory(records, [], now))
      return [changed ? merged : null, changed]
    })
  }
}
