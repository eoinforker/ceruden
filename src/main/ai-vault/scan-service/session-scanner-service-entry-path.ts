import { getForkedChildEntryPath } from '../../worker-threads/forked-child-entry-path'

// cerudend resolves this literal beside cerudend.js; build-cerudend.mjs emits it from CERUDEND_CHILD_ENTRY_POINTS.
export const AI_VAULT_SERVICE_ENTRY_FILENAME = 'session-scanner-service-entry.js'

export function getAiVaultServiceEntryPath(): string {
  return getForkedChildEntryPath(AI_VAULT_SERVICE_ENTRY_FILENAME)
}
