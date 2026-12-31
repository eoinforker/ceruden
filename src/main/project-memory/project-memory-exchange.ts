// Swaps a project's memory with the paired computers that have the same project.
import { z } from 'zod'
import { withTimeoutResult } from '../../shared/concurrency/promise-timeout-fallback'
import type { ProjectMemoryRecord } from '../../shared/project-memory/project-memory'
import { lazyZodSchema } from '../../shared/schema/lazy-zod-schema'
import type { PairedBotServers } from '../bots/paired-bot-rosters'
import { isSharedProjectKey } from './project-memory-place'
import { readableMemory, type ProjectMemoryStore } from './project-memory-store'

const CALL_TIMEOUT_MS = 4_000
/** How long a reader waits for the others before it answers with what is here. */
const READ_WAIT_MS = 1_500
const FRESH_MS = 5_000
/** A computer without the project, or on an older Ceruden, is asked again after this. */
const ASK_AGAIN_MS = 5 * 60_000

const Answer = lazyZodSchema(() =>
  z.object({ known: z.boolean(), records: z.array(z.unknown()).max(5_000) })
)

export type ProjectMemoryServers = Pick<
  PairedBotServers,
  'listOrchestrationWorkerServers' | 'callOrchestrationWorkerServer'
>

const newsKey = (record: ProjectMemoryRecord): string =>
  [record.id, record.removedAt ?? '', record.endsAt ?? '', record.endedAt ?? ''].join(':')

export class ProjectMemoryExchange {
  private readonly swapped = new Map<string, number>()
  private readonly without = new Map<string, number>()
  private readonly sharing = new Map<string, Set<string>>()
  private readonly running = new Map<string, Promise<void>>()

  constructor(private readonly store: ProjectMemoryStore) {}

  isShared(project: string): boolean {
    return (this.sharing.get(project)?.size ?? 0) > 0
  }

  /** Before a read: recent enough, or as much as answers in time. */
  async refresh(servers: ProjectMemoryServers, project: string): Promise<void> {
    if (Date.now() - (this.swapped.get(project) ?? 0) < FRESH_MS) {
      return
    }
    await withTimeoutResult(this.swap(servers, project), READ_WAIT_MS)
  }

  /** After a change: the others hear of it without the writer waiting. */
  announce(servers: ProjectMemoryServers, project: string): void {
    const running = this.running.get(project) ?? Promise.resolve()
    void running.then(() => this.swap(servers, project))
  }

  private swap(servers: ProjectMemoryServers, project: string): Promise<void> {
    if (!isSharedProjectKey(project)) {
      return Promise.resolve()
    }
    const running = this.running.get(project)
    if (running) {
      return running
    }
    const run = this.swapAll(servers, project)
      .catch(() => undefined)
      .finally(() => {
        this.swapped.set(project, Date.now())
        this.running.delete(project)
      })
    this.running.set(project, run)
    return run
  }

  private async swapAll(servers: ProjectMemoryServers, project: string): Promise<void> {
    const listed = await servers.listOrchestrationWorkerServers()
    const sharing = new Set<string>()
    this.sharing.set(
      project,
      new Set(
        [...(this.sharing.get(project) ?? [])].filter((id) =>
          listed.some(({ environmentId }) => environmentId === id)
        )
      )
    )
    await Promise.all(
      listed.map(async ({ environmentId }) => {
        const asked = `${environmentId}\n${project}`
        if (Date.now() - (this.without.get(asked) ?? 0) < ASK_AGAIN_MS) {
          return
        }
        try {
          if (await this.swapWith(servers, environmentId, project)) {
            sharing.add(environmentId)
          } else {
            this.without.set(asked, Date.now())
          }
        } catch (error) {
          if (error instanceof Error && 'code' in error && error.code === 'method_not_found') {
            this.without.set(asked, Date.now())
          }
        }
      })
    )
    sharing.forEach((id) => this.sharing.get(project)?.add(id))
  }

  private async swapWith(
    servers: ProjectMemoryServers,
    environmentId: string,
    project: string
  ): Promise<boolean> {
    const call = async (records: readonly ProjectMemoryRecord[]) => {
      const answered = await withTimeoutResult(
        servers.callOrchestrationWorkerServer(
          environmentId,
          'projectMemory.exchange',
          { project, records },
          CALL_TIMEOUT_MS
        ),
        CALL_TIMEOUT_MS
      )
      if (!answered.ok) {
        throw new Error('timeout')
      }
      return Answer.parse(answered.value)
    }
    // Asked with nothing first, so a computer without the project is never sent its memory.
    const theirs = await call([])
    if (!theirs.known) {
      return false
    }
    await this.store.merge(project, theirs.records)
    const held = new Set(readableMemory(theirs.records).map(newsKey))
    const news = (await this.store.read(project)).filter((record) => !held.has(newsKey(record)))
    if (news.length > 0) {
      await call(news)
    }
    return true
  }
}
