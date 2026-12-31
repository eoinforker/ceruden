import { createHash } from 'node:crypto'
import {
  cerudendMigrationManifestHashInput,
  serializeCerudendMigrationValue,
  type CerudendMigrationManifest
} from '../../../shared/cerudend-migration/cerudend-migration-manifest'

export function computeCerudendMigrationManifestSha256(
  manifest: Omit<CerudendMigrationManifest, 'manifestSha256'>
): string {
  return createHash('sha256').update(cerudendMigrationManifestHashInput(manifest)).digest('hex')
}

/** Hash the received manifest: unknown fields from newer peers are part of its signature. */
export function assertCerudendMigrationManifestDigest(manifest: unknown): void {
  if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest)) {
    throw new Error('cerudend_migration_manifest_invalid')
  }
  const unsigned = Object.fromEntries(
    Object.entries(manifest).filter(([key]) => key !== 'manifestSha256')
  )
  const digest = createHash('sha256')
    .update(serializeCerudendMigrationValue(unsigned))
    .digest('hex')
  if (!('manifestSha256' in manifest) || digest !== manifest.manifestSha256) {
    throw new Error('cerudend_migration_manifest_digest_mismatch')
  }
}
