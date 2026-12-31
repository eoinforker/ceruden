/** Finished automation runs travel as one blob; the signed manifest carries only its digest, so run
 * history never bounds the manifest. Format changes require a new capability. */
import type { AutomationRun } from '../automations/history/automation-run'
import type { CerudendMigrationBlobDescriptor } from './cerudend-migration-blob-transfer'
import {
  serializeCerudendMigrationValue,
  type CerudendMigrationAutomationRunHistoryRef,
  type CerudendMigrationManifest
} from './cerudend-migration-manifest'
import { parseCerudendMigrationCatalogPayload } from './cerudend-migration-manifest-validation'
import { requiredRecord } from './cerudend-migration-dormant-value-validation'

const CERUDEND_MIGRATION_AUTOMATION_RUN_HISTORY_VERSION = 1

/** Canonical, so a re-export of an unchanged source reproduces the journaled digest. */
export function serializeCerudendMigrationAutomationRunHistory(
  runs: readonly AutomationRun[]
): string {
  return serializeCerudendMigrationValue({
    version: CERUDEND_MIGRATION_AUTOMATION_RUN_HISTORY_VERSION,
    runs
  })
}

export function cerudendMigrationAutomationRunHistoryBlob(
  ref: CerudendMigrationAutomationRunHistoryRef
): CerudendMigrationBlobDescriptor {
  return { blobKind: 'automation-run-history', key: 'migration', ...ref }
}

/** Blobs the manifest itself names; its commit is refused until they are staged. */
export function cerudendMigrationManifestBlobs(
  manifest: Pick<CerudendMigrationManifest, 'payload'>
): CerudendMigrationBlobDescriptor[] {
  const ref = manifest.payload.dormantState?.automationRunHistory
  return ref ? [cerudendMigrationAutomationRunHistoryBlob(ref)] : []
}

/** The manifest with its runs inline, validated against its own catalog as inline runs would be. */
export function withCerudendMigrationAutomationRunHistory<
  T extends Pick<CerudendMigrationManifest, 'payload'>
>(manifest: T, text: string): T {
  let document: unknown
  try {
    document = JSON.parse(text)
  } catch {
    throw new Error('cerudend_migration_automation_run_history_invalid')
  }
  const record = requiredRecord(document, 'cerudend_migration_automation_run_history_invalid')
  if (record.version !== CERUDEND_MIGRATION_AUTOMATION_RUN_HISTORY_VERSION) {
    throw new Error('cerudend_migration_automation_run_history_version_unsupported')
  }
  const { automationRunHistory: _ref, ...dormantState } = manifest.payload.dormantState ?? {}
  return {
    ...manifest,
    payload: parseCerudendMigrationCatalogPayload({
      ...manifest.payload,
      dormantState: { ...dormantState, automationRuns: record.runs }
    })
  }
}
