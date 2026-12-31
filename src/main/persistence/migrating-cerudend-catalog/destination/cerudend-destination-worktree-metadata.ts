import type { PersistedState } from '../../../../shared/ceruden-profiles/persisted-state-types'

import {
  type CerudendMigrationDormantStatePayload,
  serializeCerudendMigrationValue
} from '../../../../shared/cerudend-migration/cerudend-migration-manifest'
import { canonicalWorktreeIdentity } from '../../../../shared/worktree/identity'
import { composeWorktreeHostIdentity } from '../../../../shared/worktree/host-qualified-identity'
import { omitDefaultWorktreeMetaFields } from '../../../../shared/worktree/metadata/meta-persisted-defaults'

export function assertCerudendDestinationCanonicalMetadata(
  state: PersistedState,
  entries: CerudendMigrationDormantStatePayload['worktreeMeta']
): void {
  for (const { worktreeId, meta } of entries) {
    const alias = composeWorktreeHostIdentity('local', worktreeId)
    const identities = state.worktreeIdentityAliases?.[alias] ?? []
    const expectedKey = meta.instanceId
      ? canonicalWorktreeIdentity({
          worktreeId,
          executionHostId: 'local',
          instanceId: meta.instanceId
        })
      : undefined
    const candidates = new Set([
      ...identities,
      ...(expectedKey && state.worktreeMetaByIdentity?.[expectedKey] ? [expectedKey] : [])
    ])
    if (
      candidates.size > 1 ||
      [...candidates].some((key) => {
        const current = state.worktreeMetaByIdentity?.[key]
        return (
          !current ||
          key !== expectedKey ||
          serializeCerudendMigrationValue(omitDefaultWorktreeMetaFields(current)) !==
            serializeCerudendMigrationValue(omitDefaultWorktreeMetaFields(meta))
        )
      })
    ) {
      throw new Error(`cerudend_migration_dormant_id_conflict:worktree_meta:${worktreeId}`)
    }
  }
}
