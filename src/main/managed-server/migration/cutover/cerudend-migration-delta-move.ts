/** Journal only additions made after conversion to the same server; retain the full journal chain and source rows. Stage conflicts leave the changed mark and source intact; uncertain outcomes keep the journal for resume. */
import {
  CERUDEND_MIGRATION_SOURCE_CUTOVER_VERSION,
  type CerudendMigrationSourceCutover
} from '../../../../shared/cerudend-migration/cerudend-migration-source-cutover'
import type { CerudendDeltaMoveResult } from '../../../../shared/remote-runtime/cerudend-lifecycle/cerudend-managed-runtime'
import { recordManagedCerudendMigration } from '../../../../shared/remote-runtime/host-store/runtime-environment-managed-cerudend-store'
import type { KnownRuntimeEnvironment } from '../../../../shared/remote-runtime/host-catalog/runtime-environments'
import type { SshTarget } from '../../../../shared/remote-runtime/ssh/ssh-types'
import type { Store } from '../../../persistence/loading-store/store'
import {
  abortCerudendMigrationCutover,
  commitCerudendMigrationDestination,
  type CerudendMigrationCutoverContext,
  type CerudendMigrationDestinationCatalog
} from './cerudend-migration-cutover-coordinator'
import {
  findCerudendMigrationSourceCutoverForTarget,
  listCerudendMigrationCutoverChainForTarget,
  removeCerudendMigrationSourceCutover,
  writeCerudendMigrationSourceCutover
} from '../../../persistence/migrating-cerudend-catalog/cutover-journals/cerudend-migration-cutover-journal'
import {
  committedCerudendMigrationChain,
  cerudendDeltaSourceStore,
  planCerudendDeltaMove,
  unfinishedCerudendDelta,
  type CerudendDeltaMovePlan
} from './cerudend-migration-delta-plan'
import { assertCerudendMigrationRequestFits } from '../catalog/cerudend-migration-request-budget'
import { retainCerudendMigrationSource } from '../../../persistence/migrating-cerudend-catalog/retained-source/cerudend-migration-source-retention'
import {
  assessCerudendMigrationTerminals,
  type CerudendMigrationTerminalVerdict,
  retireProvenExitedLeases,
  type CensusHostRelayTerminals
} from '../../../ssh/migration-source/cerudend-migration-terminal-gate'
import {
  currentCerudendSourceFingerprint,
  cerudendCatalogFingerprint,
  unmovedCerudendSourceRows,
  withKeptCerudendSourceRows
} from '../../../persistence/migrating-cerudend-catalog/retained-source/cerudend-retained-source'
import { collectCerudendMigrationSourceCatalog } from '../../../persistence/migrating-cerudend-catalog/source/catalog/cerudend-source-catalog'
import type { SshTargetCerudendClaims } from '../../../ssh/targets/ssh-target-cerudend-claims'
import { cerudendMigrationRefusalReason } from './cerudend-migration-refusal-reason'
import { errorMessage } from '../../../../shared/errors/error-message'

type CerudendDeltaMoveArgs = {
  userDataPath: string
  store: Store
  claims: SshTargetCerudendClaims
  target: SshTarget
  environment: KnownRuntimeEnvironment
  /** Build the destination after opening its tunnel: re-pairing during open can replace commit credentials. */
  connectDestination: () => Promise<CerudendMigrationDestinationCatalog>
  /** Host census proves exit or identifies terminals preserved by the legacy bridge. */
  censusHost?: CensusHostRelayTerminals | null
  /** Serialize journal-through-commit with all other lifecycle changes to this host. */
  runTargetLifecycle: <T>(targetId: string, operation: () => Promise<T>) => Promise<T>
  now?: () => Date
}

export async function runCerudendDeltaMove(
  args: CerudendDeltaMoveArgs
): Promise<CerudendDeltaMoveResult> {
  const { userDataPath, store, target } = args
  const now = args.now ?? (() => new Date())
  const plan = planCerudendDeltaMove(userDataPath, store, target, { now })
  // Capture baseline with the manifest before awaiting so both describe the same source.
  const planned = currentCerudendSourceFingerprint(store, target)
  if (!plan.resumes && plan.added.length === 0) {
    return refuse('cerudend_delta_nothing_new', 'An older build added nothing new to move.')
  }
  if (plan.blockers.length > 0) {
    return {
      ...refuse(
        'cerudend_migration_preflight_blocked',
        cerudendMigrationRefusalReason(plan.blockers)
      ),
      blockers: plan.blockers
    }
  }
  if (!plan.resumes) {
    // Reject before journaling or an unsendable delta could pin the fence permanently.
    assertCerudendMigrationRequestFits({ manifest: plan.manifest })
  }
  const terminals = await assessCerudendMigrationTerminals(store, target.id, args.censusHost)
  if (terminals.verdict !== 'exited' && terminals.verdict !== 'bridged') {
    return refuse('cerudend_migration_terminals', terminals.reason)
  }
  const settled: SettledTerminals = terminals
  retireProvenExitedLeases(store, target.id, terminals)
  return args.runTargetLifecycle(target.id, async () => {
    // Another move may have journaled or finished while waiting for the lifecycle lock.
    const changedAt = store.getSshTarget(target.id)?.cerudendFence?.sourceChangedAt
    const head = findCerudendMigrationSourceCutoverForTarget(userDataPath, target.id)
    if (!changedAt || head?.migrationId !== (plan.resumes ?? plan.head).migrationId) {
      return refuse('cerudend_delta_superseded', 'Another move of this host ran first.')
    }
    // Source remains writable before fencing; edits during census must not silently become the manifest's baseline.
    if (!plan.resumes && planned !== currentCerudendSourceFingerprint(store, target)) {
      return refuse(
        'cerudend_delta_source_changed',
        'This host changed while the move was starting. Try the move again.'
      )
    }
    const cutover = plan.resumes ?? journalDelta(args, plan, planned, settled, now)
    return commitDelta(args, plan, cutover, changedAt, now)
  })
}

type SettledTerminals = Extract<CerudendMigrationTerminalVerdict, { verdict: 'exited' | 'bridged' }>

function journalDelta(
  args: CerudendDeltaMoveArgs,
  plan: CerudendDeltaMovePlan,
  planned: string,
  terminals: SettledTerminals,
  now: () => Date
): CerudendMigrationSourceCutover {
  const timestamp = now().toISOString()
  const cutover: CerudendMigrationSourceCutover = {
    version: CERUDEND_MIGRATION_SOURCE_CUTOVER_VERSION,
    migrationId: plan.manifest.migrationId,
    phase: 'source-fenced',
    startedAt: timestamp,
    updatedAt: timestamp,
    destinationEnvironmentId: plan.environmentId,
    destinationName: plan.head.destinationName,
    sshTargetId: args.target.id,
    sshTargetGeneration: plan.head.sshTargetGeneration,
    manifestSha256: plan.manifest.manifestSha256,
    provenPtyIds: terminals.verdict === 'exited' ? terminals.provenPtyIds : [],
    // COMPAT(legacy-relay-bridge): a move leaves relay terminals running for the bridge too.
    ...(terminals.verdict === 'bridged' ? { bridgedPtyIds: terminals.bridgedPtyIds } : {}),
    supersedesMigrationId: plan.head.migrationId,
    // Retained rows must match the whole source captured with this manifest.
    sourceBaselineFingerprint: planned,
    manifest: plan.manifest
  }
  writeCerudendMigrationSourceCutover(args.userDataPath, cutover)
  return cutover
}

async function commitDelta(
  args: CerudendDeltaMoveArgs,
  plan: CerudendDeltaMovePlan,
  cutover: CerudendMigrationSourceCutover,
  changedAt: string,
  now: () => Date
): Promise<CerudendDeltaMoveResult> {
  const { userDataPath, store, target } = args
  // Clear the changed mark and freeze source for the move.
  store.updateSshTarget(target.id, { cerudendFence: { environmentId: plan.environmentId } })
  await args.claims.flush()
  // Record before any new/resumed commit so rollback cannot cross the migration.
  await recordManagedCerudendMigration(userDataPath, plan.environmentId, now().toISOString())
  let destination: CerudendMigrationDestinationCatalog
  try {
    destination = await args.connectDestination()
  } catch (error) {
    // No request reached the server; keep the journal for later resume.
    await restoreChangedMark(args, cutover, changedAt)
    throw error
  }
  const context: CerudendMigrationCutoverContext = {
    userDataPath,
    store: plan.source,
    freshSource: () => cerudendDeltaSourceStore(store, target, plan.moved, cutover.manifest),
    claims: args.claims,
    destination,
    now
  }
  try {
    const committed = await commitCerudendMigrationDestination(context, cutover.migrationId)
    if (committed.phase !== 'destination-committed' && committed.phase !== 'source-retired') {
      throw new Error(`cerudend_migration_commit_not_proven:${committed.phase}`)
    }
  } catch (error) {
    const released = await releaseUncommittedDelta(args, context, cutover, changedAt)
    if (released === 'released') {
      return refuse('cerudend_delta_refused_by_server', errorMessage(error))
    }
    if (released === 'kept') {
      throw error
    }
  }
  await retainCerudendMigrationSource(userDataPath, cutover.migrationId, store, now)
  return { outcome: 'moved', migrationId: cutover.migrationId }
}

/** Release only on proven destination absence; otherwise retain journal for resume. Restore the host's changed mark either way. */
async function releaseUncommittedDelta(
  args: CerudendDeltaMoveArgs,
  context: CerudendMigrationCutoverContext,
  cutover: CerudendMigrationSourceCutover,
  changedAt: string
): Promise<'released' | 'committed' | 'kept'> {
  const restoreMark = (): Promise<void> => restoreChangedMark(args, cutover, changedAt)
  try {
    const result = await abortCerudendMigrationCutover(context, cutover.migrationId, async () => {
      // Restore the mark first so a crash during journal removal leaves a resumable marked host.
      await restoreMark()
      removeCerudendMigrationSourceCutover(args.userDataPath, cutover.migrationId)
    })
    return result.outcome === 'released' ? 'released' : 'committed'
  } catch {
    await restoreMark()
    return 'kept'
  }
}

async function restoreChangedMark(
  args: Pick<CerudendDeltaMoveArgs, 'store' | 'claims'>,
  cutover: CerudendMigrationSourceCutover,
  changedAt: string
): Promise<void> {
  args.store.updateSshTarget(cutover.sshTargetId, {
    cerudendFence: { environmentId: cutover.destinationEnvironmentId, sourceChangedAt: changedAt }
  })
  await args.claims.flush()
}

/** Keep older-build changes only in retained profile rows. */
export async function keepCerudendServerVersion(args: {
  userDataPath: string
  store: Store
  claims: SshTargetCerudendClaims
  target: SshTarget
}): Promise<void> {
  const environmentId = args.target.cerudendFence?.environmentId
  const chain = listCerudendMigrationCutoverChainForTarget(args.userDataPath, args.target.id)
  if (unfinishedCerudendDelta(chain)) {
    // Unfinished moves may already have copied rows; only commit/abort can decide.
    throw new Error('cerudend_delta_move_unfinished')
  }
  const head = committedCerudendMigrationChain(chain).at(-1)
  if (!environmentId || !args.target.cerudendFence?.sourceChangedAt || !head) {
    throw new Error('cerudend_delta_not_changed')
  }
  const current = collectCerudendMigrationSourceCatalog(args.store, args.target)
  const unmoved = unmovedCerudendSourceRows(current, committedCerudendMigrationChain(chain))
  writeCerudendMigrationSourceCutover(args.userDataPath, {
    ...withKeptCerudendSourceRows(head, unmoved),
    // Explicit reconcile accepts the current retained source as the new baseline.
    sourceBaselineFingerprint: cerudendCatalogFingerprint(current)
  })
  args.store.updateSshTarget(args.target.id, { cerudendFence: { environmentId } })
  await args.claims.flush()
}

function refuse(
  code: string,
  reason: string
): Extract<CerudendDeltaMoveResult, { outcome: 'refused' }> {
  return { outcome: 'refused', code, reason }
}
