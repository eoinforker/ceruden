import type { CerudendMigrationStagedCatalog } from './cerudend-migration-manifest'
import {
  CERUDEND_MIGRATION_MANIFEST_VERSION,
  parseCerudendMigrationManifest
} from './cerudend-migration-manifest-validation'
import { isRecord } from './cerudend-migration-manifest-fields'

export const MAX_CERUDEND_MIGRATION_STAGED_CATALOGS = 4

export function normalizeCerudendMigrationStagedCatalogs(
  value: unknown
): CerudendMigrationStagedCatalog[] {
  if (!Array.isArray(value)) {
    return []
  }
  const staged: CerudendMigrationStagedCatalog[] = []
  const seen = new Set<string>()
  for (let index = value.length - 1; index >= 0; index--) {
    try {
      const entry = parseStagedCatalog(value[index])
      if (!seen.has(entry.manifest.migrationId)) {
        seen.add(entry.manifest.migrationId)
        staged.push(entry)
        if (staged.length === MAX_CERUDEND_MIGRATION_STAGED_CATALOGS) {
          break
        }
      }
    } catch {
      // Invalid staging cannot prove fencing; drop it fail-closed.
    }
  }
  // Keep the migration journal runnable in the documented Node 18 rollback slot.
  return staged.reduceRight<CerudendMigrationStagedCatalog[]>((reversed, entry) => {
    reversed.push(entry)
    return reversed
  }, [])
}

function parseStagedCatalog(value: unknown): CerudendMigrationStagedCatalog {
  if (!isRecord(value) || value.version !== CERUDEND_MIGRATION_MANIFEST_VERSION) {
    throw new Error('cerudend_migration_staged_catalog_invalid')
  }
  const stagedAt = typeof value.stagedAt === 'string' ? value.stagedAt : ''
  if (!Number.isFinite(Date.parse(stagedAt))) {
    throw new Error('cerudend_migration_staged_at_invalid')
  }
  return {
    version: CERUDEND_MIGRATION_MANIFEST_VERSION,
    manifest: parseCerudendMigrationManifest(value.manifest),
    stagedAt
  }
}
