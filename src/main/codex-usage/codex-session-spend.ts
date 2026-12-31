import { basename } from 'node:path'
import { open, stat } from 'node:fs/promises'
import type {
  SessionSpend,
  SessionSpendRequest
} from '../../shared/backend/backend-service-constants'
import {
  cachedSpendReader,
  codexSessionFiles,
  sessionSpend,
  type PricedTurn
} from '../usage/session-spend/session-spend'
import { readJsonlLinesFromOffset } from '../usage/source-input/jsonl/jsonl-line-offsets'
import { listCodexSessionFiles } from './codex-session-file-discovery'
import { estimateCostUsd } from './codex-usage-cost-estimate'
import { parseCodexUsageRecord, type CodexUsageParseContext } from './codex-usage-record-parser'

const HEAD_BYTES = 256 * 1024
const PARENT_THREAD = /"parent_thread_id"\s*:\s*"([0-9a-f-]{36})"/

const readTurns = cachedSpendReader(async (filePath) => {
  const context: CodexUsageParseContext = {
    sessionId: basename(filePath, '.jsonl'),
    sessionCwd: null,
    currentCwd: null,
    currentModel: null,
    previousTotals: null
  }
  const turns: PricedTurn[] = []
  for await (const { line } of readJsonlLinesFromOffset(filePath, 0)) {
    const event = parseCodexUsageRecord(line, context)
    if (event) {
      turns.push({
        at: Date.parse(event.timestamp),
        key: event.eventKey,
        costUsd: estimateCostUsd(event.model, event)
      })
    }
  }
  return turns
})

/** Which thread started each rollout written since; the first line names it, and never changes. */
const parentOf = new Map<string, string | null>()

async function readParent(filePath: string): Promise<string | null> {
  const known = parentOf.get(filePath)
  if (known !== undefined) {
    return known
  }
  const handle = await open(filePath, 'r')
  try {
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(HEAD_BYTES), 0, HEAD_BYTES, 0)
    const [first = ''] = buffer.toString('utf8', 0, bytesRead).split('\n', 1)
    const parent = PARENT_THREAD.exec(first)?.[1] ?? null
    if (first) {
      parentOf.set(filePath, parent)
    }
    return parent
  } finally {
    await handle.close()
  }
}

export async function codexSessionSpend({
  sessions
}: SessionSpendRequest): Promise<SessionSpend[]> {
  const files = await listCodexSessionFiles()
  const since = Math.min(...sessions.map(({ from }) => from))
  const parents = new Map<string, string>()
  for (const filePath of files) {
    if ((await stat(filePath)).mtimeMs < since) {
      continue
    }
    const parent = await readParent(filePath)
    if (parent) {
      parents.set(basename(filePath, '.jsonl').slice(-36), parent)
    }
  }
  return sessionSpend(sessions, (id) => codexSessionFiles(files, parents, id), readTurns)
}
