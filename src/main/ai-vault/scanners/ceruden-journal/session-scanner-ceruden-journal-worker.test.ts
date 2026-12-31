import { expect, it } from 'vitest'
import type { AiVaultScanIssue } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { inProcessWorker } from '../../../worker-threads/in-process-worker.test-fixture'
import type { CerudenJournalSqliteRequest } from './ceruden-journal-sqlite-protocol'
import { CerudenJournalSqliteWorkerClient } from './session-scanner-ceruden-journal-worker'

const dbPath = '/state/ceruden-journal.sqlite'

async function discoverIssues(
  workerFactory: ConstructorParameters<typeof CerudenJournalSqliteWorkerClient>[0]['workerFactory']
): Promise<AiVaultScanIssue[]> {
  const client = new CerudenJournalSqliteWorkerClient({ workerFactory, log: () => {} })
  const issues: AiVaultScanIssue[] = []
  try {
    expect(await client.discover({ dbPath, issues })).toEqual([])
  } finally {
    client.dispose()
  }
  return issues
}

// kind 'scope' + the db path keep the journal's indexed sessions from being evicted on a failed read.
it('reports a journal worker that cannot start under the Ceruden journal code, scoped to the database', async () => {
  const issues = await discoverIssues(() => {
    throw new Error('spawn refused')
  })
  expect(issues).toHaveLength(1)
  expect(issues[0]).toMatchObject({
    agent: 'devin',
    kind: 'scope',
    path: dbPath,
    messageCode: 'cerudenJournalScannerUnavailable'
  })
  expect(issues[0].messageDetail).toBeUndefined()
})

it('reports a failed journal discover under the Ceruden journal code with the verbatim detail', async () => {
  const issues = await discoverIssues(
    inProcessWorker((request: CerudenJournalSqliteRequest) => ({
      id: request.id,
      ok: true,
      kind: 'cerudenJournalParse',
      value: null
    })).factory
  )
  expect(issues).toHaveLength(1)
  expect(issues[0]).toMatchObject({
    agent: 'devin',
    kind: 'scope',
    path: dbPath,
    messageCode: 'cerudenJournalScanIncomplete',
    messageDetail: 'Unexpected Ceruden journal discover response.'
  })
})
