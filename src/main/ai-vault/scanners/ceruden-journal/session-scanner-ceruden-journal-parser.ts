import type { AiVaultSession } from '../../../../shared/ai-vault/contracts/ai-vault-types'
import { shouldCaptureFullFirstUserPrompt } from '../../prompts/session-scanner-first-user-prompt'
import { throwIfAiVaultScanCancelled } from '../../scan-lifecycle/ai-vault-scan-cancellation'
import { parseCerudenJournalSessionViaWorker } from './session-scanner-ceruden-journal-worker'

/** List metadata only; transcript consumers read journals through readCerudenJournalTranscript. */
export async function parseCerudenJournalSession(args: {
  dbPath: string
  cerudenSessionId: string
  platform: NodeJS.Platform
  signal?: AbortSignal
  folderWorkspacePathsById?: Readonly<Record<string, string>>
}): Promise<AiVaultSession | null> {
  throwIfAiVaultScanCancelled(args.signal)
  return parseCerudenJournalSessionViaWorker({
    dbPath: args.dbPath,
    cerudenSessionId: args.cerudenSessionId,
    platform: args.platform,
    fullFirstUserPrompt: shouldCaptureFullFirstUserPrompt(),
    folderWorkspacePathsById: args.folderWorkspacePathsById,
    signal: args.signal
  })
}
