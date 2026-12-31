import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { spawnWorkerThread } from '../../../worker-threads/worker-thread-spawn'
import type * as CerudenJournalWorker from './session-scanner-ceruden-journal-worker'

let client: CerudenJournalWorker.CerudenJournalSqliteWorkerClient | null = null

/** Mock factory body: route the journal worker API to a real reader thread running the source entry. */
export function realCerudenJournalWorker(
  actual: typeof CerudenJournalWorker
): typeof CerudenJournalWorker {
  const require = createRequire(import.meta.url)
  const loader = require.resolve('tsx/cjs')
  const entry = resolve('src/main/foreign-sqlite-readers/foreign-sqlite-reader-entry.ts')
  const current = () => {
    client ??= new actual.CerudenJournalSqliteWorkerClient({
      workerFactory: () =>
        spawnWorkerThread(`require(${JSON.stringify(loader)}); require(${JSON.stringify(entry)})`, {
          name: 'ceruden-foreign-sqlite-reader',
          eval: true,
          execArgv: ['--conditions=ceruden-source']
        })
    })
    return client
  }
  return {
    ...actual,
    getCerudenJournalSqliteClient: async () => current(),
    discoverCerudenJournalRowsViaWorker: (args) => current().discover(args),
    parseCerudenJournalSessionViaWorker: (args) => current().parse(args),
    captureCerudenJournalSessionViaWorker: (args) => current().capture(args)
  }
}

export function disposeRealCerudenJournalWorker(): void {
  client?.dispose()
  client = null
}
