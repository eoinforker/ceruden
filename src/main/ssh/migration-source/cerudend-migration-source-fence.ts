/** Persist journal, fence, then profile flush before remote calls. Crashes may leave a non-authoritative stale journal; a fence without a journal requires destination evidence before release. */
import { randomUUID } from 'node:crypto'
import { getManagedCerudendFenceEnvironmentId } from '../../../shared/remote-runtime/ssh/managed-cerudend-ssh-owner'
import type { CerudendMigrationBlocker } from '../../../shared/cerudend-migration/cerudend-migration-preflight'
import {
  CERUDEND_MIGRATION_SOURCE_CUTOVER_VERSION,
  type CerudendMigrationSourceCutover
} from '../../../shared/cerudend-migration/cerudend-migration-source-cutover'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { assertCerudendMigrationRequestFits } from '../../managed-server/migration/catalog/cerudend-migration-request-budget'
import { createCerudendMigrationManifest } from '../../persistence/migrating-cerudend-catalog/source/catalog/cerudend-migration-manifest-export'
import {
  findCerudendMigrationSourceCutoverForTarget,
  removeCerudendMigrationSourceCutover,
  writeCerudendMigrationSourceCutover
} from '../../persistence/migrating-cerudend-catalog/cutover-journals/cerudend-migration-cutover-journal'
import {
  confirmCerudendMigrationTerminalsUnderFence,
  type CerudendMigrationTerminalVerdict
} from './cerudend-migration-terminal-gate'
import type { SshTargetCerudendClaims } from '../targets/ssh-target-cerudend-claims'
import {
  isBlockingCerudendMigrationBlocker,
  preflightCerudendMigrationExport,
  type CerudendMigrationPreflightStore
} from '../targets/ssh-target-cerudend-preflight'
import { cerudendMigrationRefusalReason } from '../../managed-server/migration/cutover/cerudend-migration-refusal-reason'
import {
  preservesCerudendMigrationBridgedPanes,
  type CerudendMigrationPaneLeasePredicate
} from './cerudend-migration-bridged-panes'

export const CERUDEND_MIGRATION_LEAVE_BEHIND_TERMINALS = 'cerudend_migration_leave_behind_terminals'
export const CERUDEND_MIGRATION_LEAVE_BEHIND_TERMINALS_REASON =
  'Move anyway needs every terminal on this host closed first, and Ceruden could not confirm they all exited. Close them, or end them on the host, then connect again.'

export type CerudendMigrationFenceState =
  | { state: 'none' }
  | { state: 'fenced'; cutover: CerudendMigrationSourceCutover }
  /** Empty-host deploys record provisioning intent instead of a migration journal. */
  | { state: 'owned-by-deploy'; environmentId: string }
  /** Unexplained ownership requires recovery, never automatic release. */
  | { state: 'fenced-unverifiable'; environmentId: string }
  /** Stale journals grant no staging authority. */
  | { state: 'stale-journal'; cutover: CerudendMigrationSourceCutover }

/** Throws when the journal cannot be read: an unreadable record keeps the host fenced. */
export function resolveCerudendMigrationFence(
  userDataPath: string,
  target: SshTarget
): CerudendMigrationFenceState {
  const cutover = findCerudendMigrationSourceCutoverForTarget(userDataPath, target.id)
  const ownerEnvironmentId = getManagedCerudendFenceEnvironmentId(target)
  if (cutover) {
    return ownerEnvironmentId === cutover.destinationEnvironmentId &&
      target.generation === cutover.sshTargetGeneration
      ? { state: 'fenced', cutover }
      : { state: 'stale-journal', cutover }
  }
  if (!ownerEnvironmentId) {
    return { state: 'none' }
  }
  return target.cerudendProvisioning
    ? { state: 'owned-by-deploy', environmentId: ownerEnvironmentId }
    : { state: 'fenced-unverifiable', environmentId: ownerEnvironmentId }
}

export type CerudendMigrationFenceResult =
  | { outcome: 'fenced'; cutover: CerudendMigrationSourceCutover; resumed: boolean }
  | {
      outcome: 'refused'
      verdict: 'live' | 'unverifiable'
      code: string
      reason: string
      blockers?: CerudendMigrationBlocker[]
    }

export async function fenceCerudendMigrationSource(args: {
  userDataPath: string
  store: CerudendMigrationPreflightStore
  claims: SshTargetCerudendClaims
  targetId: string
  destinationEnvironmentId: string
  destinationName: string
  terminalProof: CerudendMigrationTerminalVerdict
  isBridgedPaneLease?: CerudendMigrationPaneLeasePredicate
  now?: () => Date
  signal?: AbortSignal
}): Promise<CerudendMigrationFenceResult> {
  const target = args.store.getSshTarget(args.targetId)
  if (!target) {
    return refuse('unverifiable', 'cerudend_migration_target_not_found', 'The SSH host is gone.')
  }
  const existing = resolveCerudendMigrationFence(args.userDataPath, target)
  if (existing.state === 'fenced') {
    return existing.cutover.destinationEnvironmentId === args.destinationEnvironmentId
      ? { outcome: 'fenced', cutover: existing.cutover, resumed: true }
      : refuse('live', 'cerudend_migration_in_progress', 'Another migration holds this SSH host.')
  }
  if (existing.state !== 'none') {
    return refuse(
      'unverifiable',
      `cerudend_migration_${existing.state.replaceAll('-', '_')}`,
      fenceStateReason(existing)
    )
  }
  const proof = args.terminalProof
  if (proof.verdict !== 'exited' && proof.verdict !== 'bridged') {
    return refuse(proof.verdict, 'cerudend_migration_terminals', proof.reason)
  }
  const preflight = preflightCerudendMigrationExport(
    args.store,
    target.id,
    undefined,
    proof.verdict === 'bridged' ? proof.bridgedPtyIds : []
  )
  if (!preflight.claimable) {
    return {
      ...refuse(
        // Only a proven blocker reads live; one that is merely unanswered stays unverifiable.
        preflight.blockers
          .filter(isBlockingCerudendMigrationBlocker)
          .every((blocker) => blocker.category === 'live-or-unverifiable')
          ? 'unverifiable'
          : 'live',
        'cerudend_migration_preflight_blocked',
        cerudendMigrationRefusalReason(preflight.blockers)
      ),
      blockers: preflight.blockers
    }
  }
  const generation = args.claims.ensureGeneration(target.id)
  const now = (args.now ?? (() => new Date()))().toISOString()
  const manifest = createCerudendMigrationManifest(
    args.store,
    { ...target, generation },
    { migrationId: randomUUID(), destinationEnvironmentId: args.destinationEnvironmentId }
  )
  if (
    proof.verdict === 'bridged' &&
    target.managedServerLeaveBehind &&
    !preservesCerudendMigrationBridgedPanes(
      manifest.payload,
      args.store.getSshRemotePtyLeases(target.id),
      proof.bridgedPtyIds,
      args.isBridgedPaneLease
    )
  ) {
    return refuse(
      proof.relayVerdict,
      CERUDEND_MIGRATION_LEAVE_BEHIND_TERMINALS,
      CERUDEND_MIGRATION_LEAVE_BEHIND_TERMINALS_REASON
    )
  }
  // Reject before journaling so an unsendable manifest cannot pin the fence.
  assertCerudendMigrationRequestFits({ manifest })
  const cutover: CerudendMigrationSourceCutover = {
    version: CERUDEND_MIGRATION_SOURCE_CUTOVER_VERSION,
    migrationId: manifest.migrationId,
    phase: 'source-fenced',
    startedAt: now,
    updatedAt: now,
    destinationEnvironmentId: args.destinationEnvironmentId,
    destinationName: args.destinationName,
    sshTargetId: target.id,
    sshTargetGeneration: generation,
    manifestSha256: manifest.manifestSha256,
    provenPtyIds: proof.verdict === 'exited' ? proof.provenPtyIds : [],
    ...(proof.verdict === 'bridged' ? { bridgedPtyIds: proof.bridgedPtyIds } : {}),
    // Capture before commit; this journaled export is the evidence of what the destination receives.
    manifest
  }
  writeCerudendMigrationSourceCutover(args.userDataPath, cutover)
  args.claims.fenceForMigration(target.id, args.destinationEnvironmentId, generation)
  await args.claims.flush(args.signal)
  // Recheck under fence for terminals started after the original proof.
  const underFence = confirmCerudendMigrationTerminalsUnderFence(
    args.store,
    target.id,
    args.terminalProof
  )
  if (underFence.verdict !== 'exited' && underFence.verdict !== 'bridged') {
    await releaseUnstagedFence(args, cutover)
    return refuse(underFence.verdict, 'cerudend_migration_terminals', underFence.reason)
  }
  return { outcome: 'fenced', cutover, resumed: false }
}

type FenceReleaseArgs = {
  userDataPath: string
  claims: SshTargetCerudendClaims
  signal?: AbortSignal
}

async function releaseUnstagedFence(
  args: FenceReleaseArgs,
  cutover: CerudendMigrationSourceCutover
): Promise<void> {
  if (cutover.phase !== 'source-fenced') {
    throw new Error('cerudend_migration_fence_release_after_stage')
  }
  await releaseCerudendMigrationFence(args, cutover)
}

/** Drop owner before journal so an interrupted release leaves a harmless stale journal, never unexplained ownership. */
export async function releaseCerudendMigrationFence(
  args: FenceReleaseArgs,
  cutover: CerudendMigrationSourceCutover
): Promise<void> {
  args.claims.release(cutover.sshTargetId, cutover.destinationEnvironmentId)
  await args.claims.flush(args.signal)
  removeCerudendMigrationSourceCutover(args.userDataPath, cutover.migrationId)
}

/** Unregistered destinations could stage nothing; registered destinations must prove durable abort instead. */
export async function releaseUndeployedMigrationFence(args: {
  userDataPath: string
  claims: SshTargetCerudendClaims
  targetId: string
  isDestinationRegistered: (environmentId: string) => boolean | Promise<boolean>
  signal?: AbortSignal
}): Promise<'released' | 'none'> {
  const cutover = findCerudendMigrationSourceCutoverForTarget(args.userDataPath, args.targetId)
  if (!cutover) {
    return 'none'
  }
  if (await args.isDestinationRegistered(cutover.destinationEnvironmentId)) {
    throw new Error('cerudend_migration_destination_registered')
  }
  await releaseUnstagedFence(args, cutover)
  return 'released'
}

function fenceStateReason(state: CerudendMigrationFenceState): string {
  switch (state.state) {
    case 'owned-by-deploy':
      return 'Ceruden already runs on this SSH host.'
    case 'fenced-unverifiable':
      return 'This SSH host is held for a migration whose record is missing. Recover it from this host’s Ceruden server first.'
    case 'stale-journal':
      return 'A migration record names this SSH host but its fence is gone. Resolve that migration first.'
    case 'fenced':
    case 'none':
      return 'This SSH host is not in a state a migration can start from.'
  }
}

function refuse(
  verdict: 'live' | 'unverifiable',
  code: string,
  reason: string
): Extract<CerudendMigrationFenceResult, { outcome: 'refused' }> {
  return { outcome: 'refused', verdict, code, reason }
}
