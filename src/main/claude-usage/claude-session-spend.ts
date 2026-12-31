import type {
  SessionSpend,
  SessionSpendRequest
} from '../../shared/backend/backend-service-constants'
import {
  cachedSpendReader,
  claudeSessionFiles,
  sessionSpend
} from '../usage/session-spend/session-spend'
import { estimateCostUsd, longContextTurnTokens } from './claude-model-pricing'
import { listClaudeTranscriptFiles } from './transcript-file-discovery'
import { readClaudeUsageScanFile } from './transcript-record-parser'

const readTurns = cachedSpendReader(async (filePath) =>
  (await readClaudeUsageScanFile(filePath)).turns.map((turn) => ({
    at: Date.parse(turn.timestamp),
    key: turn.dedupeKey,
    costUsd: estimateCostUsd(turn.model, {
      ...turn,
      longContext: longContextTurnTokens(turn.model, turn)
    })
  }))
)

export async function claudeSessionSpend(
  { sessions }: SessionSpendRequest,
  profileDirs: string[]
): Promise<SessionSpend[]> {
  const files = await listClaudeTranscriptFiles(profileDirs)
  return sessionSpend(sessions, (id) => claudeSessionFiles(files, id), readTurns)
}
