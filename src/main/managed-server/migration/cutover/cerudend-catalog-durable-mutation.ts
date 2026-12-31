import type { CerudendMigrationCatalogState } from '../../../../shared/cerudend-migration/cerudend-migration-manifest'

export async function resolveDurableCerudendCatalogMutation(
  mutate: () => Promise<CerudendMigrationCatalogState>,
  read: () => Promise<CerudendMigrationCatalogState>,
  accepted: (state: CerudendMigrationCatalogState) => boolean
) {
  try {
    return await mutate()
  } catch (mutationError) {
    let observed: CerudendMigrationCatalogState
    try {
      observed = await read()
    } catch {
      throw mutationError
    }
    if (!accepted(observed)) {
      throw mutationError
    }
  }
  // State reads may reflect unflushed mutations; an idempotent acknowledgment proves durability.
  return mutate()
}
