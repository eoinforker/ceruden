import type {
  AiVaultAgent,
  AiVaultScanIssue,
  AiVaultSession
} from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { extractString } from '../../../../shared/text/trimmed-string'
import { splitWorktreeIdForFilesystem } from '../../../../shared/worktree/id'
import type { TranscriptMessage } from '../../transcripts/session-transcript-consumers'

export type CerudenJournalDiscoveryRow = {
  sessionId: string
  nativeId: string | null
  agent: AiVaultAgent
  cwd: string | null
  mtimeMs: number
  lastSequence: number
}

export type CerudenJournalDiscoverValue = {
  rows: CerudenJournalDiscoveryRow[]
  issues: AiVaultScanIssue[]
}

export type CerudenJournalCaptureResume = {
  afterSequence: number
  prefixHash: string
}

export type CerudenJournalCaptureValue = {
  session: AiVaultSession | null
  messages: TranscriptMessage[]
  mode: 'append' | 'replace'
  committedSequence: number
  prefixHash?: string
}

export type CerudenJournalDiscoverRequest = {
  id: number
  kind: 'cerudenJournalDiscover'
  dbPath: string
  folderWorkspacePathsById?: Readonly<Record<string, string>>
}

export type CerudenJournalParseRequest = {
  id: number
  kind: 'cerudenJournalParse'
  dbPath: string
  cerudenSessionId: string
  platform: NodeJS.Platform
  fullFirstUserPrompt?: boolean
  folderWorkspacePathsById?: Readonly<Record<string, string>>
}

export type CerudenJournalCaptureRequest = {
  id: number
  kind: 'cerudenJournalCapture'
  dbPath: string
  cerudenSessionId: string
  platform: NodeJS.Platform
  folderWorkspacePathsById?: Readonly<Record<string, string>>
  resume?: CerudenJournalCaptureResume
}

export type CerudenJournalSqliteRequest =
  | CerudenJournalDiscoverRequest
  | CerudenJournalParseRequest
  | CerudenJournalCaptureRequest

export type CerudenJournalSqliteResponse =
  | {
      id: number
      ok: true
      kind: 'cerudenJournalDiscover'
      value: CerudenJournalDiscoverValue
      maxSnapshotMs?: number
    }
  | {
      id: number
      ok: true
      kind: 'cerudenJournalParse'
      value: AiVaultSession | null
      maxSnapshotMs?: number
    }
  | {
      id: number
      ok: true
      kind: 'cerudenJournalCapture'
      value: CerudenJournalCaptureValue
      maxSnapshotMs?: number
    }
  | { id: number; ok: false; error: string; maxSnapshotMs?: number }

export function isCerudenJournalSqliteRequest(request: {
  kind: string
}): request is CerudenJournalSqliteRequest {
  return (
    request.kind === 'cerudenJournalDiscover' ||
    request.kind === 'cerudenJournalParse' ||
    request.kind === 'cerudenJournalCapture'
  )
}

export function resolveCerudenJournalRecordCwd(
  launchDirectory: string | null,
  workspaceId: string | null,
  workspaceKind: string | null,
  folderWorkspacePathsById?: Readonly<Record<string, string>>
): string | null {
  if (launchDirectory) {
    return launchDirectory
  }
  if (!workspaceId) {
    return null
  }
  if (workspaceKind === 'folder') {
    return extractString(folderWorkspacePathsById?.[workspaceId])
  }
  return splitWorktreeIdForFilesystem(workspaceId)?.worktreePath ?? null
}
