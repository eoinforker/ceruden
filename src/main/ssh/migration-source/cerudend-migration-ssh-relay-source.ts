import { CERUDEND_MIGRATION_SSH_RELAY_SOURCE_KIND } from '../../../shared/cerudend-migration/cerudend-migration-source-kind'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { collectCerudendMigrationSourceCatalog } from '../../persistence/migrating-cerudend-catalog/source/catalog/cerudend-source-catalog'
import type { Store } from '../../persistence/loading-store/store'
import { createCerudendMigrationManifest } from '../../persistence/migrating-cerudend-catalog/source/catalog/cerudend-migration-manifest-export'
import { IDENTITY_CERUDEND_MIGRATION_PATH_REWRITER } from '../../persistence/migrating-cerudend-catalog/path-rewrite/cerudend-migration-path-rewrite'
import type {
  CerudendMigrationSource,
  CerudendMigrationSourceCutoverPort
} from '../../managed-server/migration/cutover/cerudend-migration-source'
import { assertCerudendMigrationSourceUnchanged } from './cerudend-migration-source-assertions'
import {
  fenceCerudendMigrationSource,
  releaseCerudendMigrationFence,
  resolveCerudendMigrationFence
} from './cerudend-migration-source-fence'
import {
  assessCerudendMigrationTerminals,
  retireProvenExitedLeases,
  type CensusHostRelayTerminals
} from './cerudend-migration-terminal-gate'
import type { SshTargetCerudendClaims } from '../targets/ssh-target-cerudend-claims'
import type { CerudendMigrationPreflightStore } from '../targets/ssh-target-cerudend-preflight'
import type { CerudendMigrationPaneLeasePredicate } from './cerudend-migration-bridged-panes'

type SshRelayCutoverDeps = {
  userDataPath: string
  store: CerudendMigrationPreflightStore
  claims: SshTargetCerudendClaims
  /** Rebuild copied stores for every check so later edits remain visible. */
  freshSource?: () => CerudendMigrationPreflightStore
  signal?: AbortSignal
}

export function sshRelayMigrationCutoverPort(
  deps: SshRelayCutoverDeps
): CerudendMigrationSourceCutoverPort {
  return {
    verifyFence: (cutover) =>
      assertCerudendMigrationSourceUnchanged(
        { userDataPath: deps.userDataPath, store: deps.freshSource?.() ?? deps.store },
        cutover
      ),
    releaseFence: (cutover) => releaseCerudendMigrationFence(deps, cutover)
  }
}

export function createSshRelayMigrationSource(
  deps: SshRelayCutoverDeps & {
    store: CerudendMigrationPreflightStore &
      Pick<Store, 'getSshRemotePtyLeases' | 'markSshRemotePtyLease'>
    target: SshTarget
    /** Every relay endpoint on the host's account; without it exit can never be proven. */
    censusHost?: CensusHostRelayTerminals | null
    isBridgedPaneLease?: CerudendMigrationPaneLeasePredicate
  }
): CerudendMigrationSource {
  const { userDataPath, store, target } = deps
  return {
    ...sshRelayMigrationCutoverPort(deps),
    kind: CERUDEND_MIGRATION_SSH_RELAY_SOURCE_KIND,
    journalKey: target.id,
    collectCatalog: () => collectCerudendMigrationSourceCatalog(store, target),
    exportManifest: (options = {}) =>
      createCerudendMigrationManifest(store, target, {
        ...options,
        rewrite: IDENTITY_CERUDEND_MIGRATION_PATH_REWRITER
      }),
    assessTerminals: () => assessCerudendMigrationTerminals(store, target.id, deps.censusHost),
    retireProvenExitedTerminals: (proof) => retireProvenExitedLeases(store, target.id, proof),
    resolveFence: () => resolveCerudendMigrationFence(userDataPath, target),
    acquireFence: (args) =>
      fenceCerudendMigrationSource({
        userDataPath,
        store,
        claims: deps.claims,
        targetId: target.id,
        isBridgedPaneLease: deps.isBridgedPaneLease,
        ...args
      })
  }
}
