import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { JournalSqlReaderReply, JournalSqlReaderRequest } from './journal-sql-reader-protocol'
import { JournalSqlReaderPool } from './journal-sql-reader-pool'
import * as readerSpawn from './journal-sql-reader-spawn'

class FakeReaderWorker extends EventEmitter {
  readonly posted: JournalSqlReaderRequest[] = []

  postMessage(message: JournalSqlReaderRequest): void {
    this.posted.push(message)
  }

  reply(message: JournalSqlReaderReply): void {
    this.emit('message', message)
  }

  ref(): void {}
  unref(): void {}

  async terminate(): Promise<number> {
    this.emit('exit', 0)
    return 0
  }
}

function metadataReply(id: number): JournalSqlReaderReply {
  return {
    type: 'point',
    id,
    result: {
      kind: 'metadata',
      cursor: { epoch: 'e1', sequence: 1 },
      physicalCursor: { epoch: 'e1', sequence: 1 },
      oldestSequence: 0,
      highestFence: 1,
      queueRevision: 'rev-1',
      queueWaitingCount: 0,
      lastActivityAt: 1000,
      historyOrigin: null
    }
  }
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('JournalSqlReaderPool burst admission', () => {
  it('keeps overlapping fast point reads on one warm worker and bursts only for slow reads', async () => {
    const workers: FakeReaderWorker[] = []
    vi.spyOn(readerSpawn, 'spawnJournalSqlReader').mockImplementation(() => {
      const worker = new FakeReaderWorker()
      workers.push(worker)
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: FakeReaderWorker implements the HostedWorkerThread surface used by ReaderSlot.
      return worker as unknown as readerSpawn.JournalSqlReaderWorker
    })

    const pool = new JournalSqlReaderPool('/tmp/domain.sqlite', '/tmp/legacy.sqlite', '/tmp/r.js')

    // Prime the first warm reader and wait for it to finish opening.
    const r1 = pool.point({ sessionId: 's1', operation: { kind: 'metadata' } })
    expect(workers).toHaveLength(1)
    workers[0]!.reply({ type: 'ready' })
    await vi.waitFor(() => expect(workers[0]!.posted).toHaveLength(1))

    // Two more overlapping fast point reads must reuse the single warm worker (no 41 MB burst).
    const r2 = pool.point({ sessionId: 's2', operation: { kind: 'metadata' } })
    const r3 = pool.point({ sessionId: 's3', operation: { kind: 'metadata' } })
    expect(workers).toHaveLength(1)
    // Per-slot admission admits 2 in flight and queues the 3rd on the same warm worker.
    await vi.waitFor(() => expect(workers[0]!.posted).toHaveLength(2))
    workers[0]!.reply(metadataReply(workers[0]!.posted[0]!.id))
    workers[0]!.reply(metadataReply(workers[0]!.posted[1]!.id))
    await vi.waitFor(() => expect(workers[0]!.posted).toHaveLength(3))
    workers[0]!.reply(metadataReply(workers[0]!.posted[2]!.id))
    expect(workers).toHaveLength(1)
    await Promise.all([r1, r2, r3])

    // Start a slow domain-history read on worker 0; a concurrent point read should burst to worker 1.
    const slow = pool.domainHistory({ sessionId: 's1', direction: 'tail', limit: 50 })
    await vi.waitFor(() => expect(workers[0]!.posted).toHaveLength(4))
    const fastDuringSlow = pool.point({ sessionId: 's4', operation: { kind: 'metadata' } })
    expect(workers).toHaveLength(2)

    workers[1]!.reply({ type: 'ready' })
    await vi.waitFor(() => expect(workers[1]!.posted).toHaveLength(1))

    const slowReq = workers[0]!.posted.at(-1)!
    workers[0]!.reply({
      type: 'page',
      id: slowReq.id,
      result: {
        ok: true,
        page: {
          sessionId: 's1',
          epoch: 'e1',
          direction: 'after',
          window: { oldest: null, newest: null, nextCursor: { epoch: 'e1', sequence: 1 } },
          items: [],
          removedItemIds: [],
          submissions: [],
          hasOlder: false,
          hasNewer: false
        }
      }
    })
    workers[1]!.reply(metadataReply(workers[1]!.posted[0]!.id))

    await Promise.all([slow, fastDuringSlow])
    await pool.close()
  })
})
