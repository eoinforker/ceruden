/** Legacy SSH omits source.kind to preserve signed bytes/digests. Other kinds must set kind and omit sshTargetId:
 * older destinations strip unknown fields, then fail parsing instead of importing a non-SSH source as SSH. */
import type {
  CerudendMigrationLocalWslManifestSource,
  CerudendMigrationManifestSource,
  CerudendMigrationSshManifestSource
} from './cerudend-migration-manifest'
import { CERUDEND_MIGRATION_LOCAL_WSL_SOURCE_RUNTIME_CAPABILITY } from '../remote-runtime/protocol/cerudend-runtime-capabilities'

export const CERUDEND_MIGRATION_SSH_RELAY_SOURCE_KIND = 'ssh-relay' as const

/** Non-SSH kinds and the destination capability that proves a destination parses each one. */
export const CERUDEND_MIGRATION_SOURCE_KIND_CAPABILITIES = {
  'local-wsl': CERUDEND_MIGRATION_LOCAL_WSL_SOURCE_RUNTIME_CAPABILITY
} as const

export type CerudendMigrationNonSshSourceKind =
  keyof typeof CERUDEND_MIGRATION_SOURCE_KIND_CAPABILITIES
export type CerudendMigrationSourceKind =
  | typeof CERUDEND_MIGRATION_SSH_RELAY_SOURCE_KIND
  | CerudendMigrationNonSshSourceKind

export const CERUDEND_MIGRATION_SOURCE_KIND_UNKNOWN = 'cerudend_migration_source_kind_unknown'

/** A manifest source as it travels: this build may not know every field a newer peer signed. */
export type CerudendMigrationWireSource = Readonly<Record<string, unknown>>

export function cerudendMigrationManifestSourceKind(
  source: CerudendMigrationWireSource
): CerudendMigrationSourceKind {
  if (source.kind === undefined) {
    return CERUDEND_MIGRATION_SSH_RELAY_SOURCE_KIND
  }
  // An explicit 'ssh-relay' is refused too: SSH has exactly one encoding, so one digest.
  if (isNonSshSourceKind(source.kind)) {
    return source.kind
  }
  throw new Error(CERUDEND_MIGRATION_SOURCE_KIND_UNKNOWN)
}

function isNonSshSourceKind(kind: unknown): kind is CerudendMigrationNonSshSourceKind {
  return (
    typeof kind === 'string' && Object.hasOwn(CERUDEND_MIGRATION_SOURCE_KIND_CAPABILITIES, kind)
  )
}

/** The capability a destination must advertise before it may see this source; null for SSH. */
export function requiredCerudendMigrationSourceCapability(
  source: CerudendMigrationWireSource
): string | null {
  const kind = cerudendMigrationManifestSourceKind(source)
  return kind === CERUDEND_MIGRATION_SSH_RELAY_SOURCE_KIND
    ? null
    : CERUDEND_MIGRATION_SOURCE_KIND_CAPABILITIES[kind]
}

export function isCerudendMigrationLocalWslSource(
  source: CerudendMigrationManifestSource
): source is CerudendMigrationLocalWslManifestSource {
  return 'kind' in source && source.kind === 'local-wsl'
}

/** For the SSH conversion's own steps: a WSL manifest reaching them is a bug, never a fallback. */
export function requireCerudendMigrationSshSource(
  source: CerudendMigrationManifestSource
): CerudendMigrationSshManifestSource {
  if (isCerudendMigrationLocalWslSource(source)) {
    throw new Error('cerudend_migration_source_not_ssh')
  }
  return source
}
