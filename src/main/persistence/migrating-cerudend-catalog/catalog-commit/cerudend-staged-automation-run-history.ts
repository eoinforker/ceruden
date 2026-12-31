import {
  cerudendMigrationAutomationRunHistoryBlob,
  withCerudendMigrationAutomationRunHistory
} from '../../../../shared/cerudend-migration/cerudend-migration-automation-run-history'
import type { CerudendMigrationManifest } from '../../../../shared/cerudend-migration/cerudend-migration-manifest'
import { readCerudendMigrationBlob } from '../blob-transfer/cerudend-migration-blob-staging'

/** The manifest signs the history's digest, so its rows import with the catalog or not at all. */
export function withStagedAutomationRunHistory(
  manifest: CerudendMigrationManifest,
  blobRoot: string
): CerudendMigrationManifest {
  const ref = manifest.payload.dormantState?.automationRunHistory
  if (!ref) {
    return manifest
  }
  const descriptor = cerudendMigrationAutomationRunHistoryBlob(ref)
  return withCerudendMigrationAutomationRunHistory(
    manifest,
    readCerudendMigrationBlob(manifest, blobRoot, descriptor).toString('utf8')
  )
}
