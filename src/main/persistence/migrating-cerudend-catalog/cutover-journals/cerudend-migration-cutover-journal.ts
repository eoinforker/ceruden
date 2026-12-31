/** Persist journals in owner-only profile sidecars: older profile schemas drop unknown fields but retain fences, so an in-profile journal could vanish on downgrade. Unreadable journals fail closed. */
import {
  MAX_CERUDEND_MIGRATION_SOURCE_CUTOVERS,
  isRetainedCerudendMigrationSourceCutover,
  parseCerudendMigrationSourceCutover,
  type CerudendMigrationSourceCutover
} from '../../../../shared/cerudend-migration/cerudend-migration-source-cutover'
import {
  createMigrationJournalDirectory,
  orderMigrationJournalChain
} from './migration-journal-directory'

class CerudendMigrationCutoverJournalUnreadableError extends Error {
  constructor(detail: string) {
    super(`The migration journal cannot be read, so the SSH host stays fenced: ${detail}`)
    this.name = 'CerudendMigrationCutoverJournalUnreadableError'
  }
}

type JournalChangeListener = (userDataPath: string) => void
let journalChangeListener: JournalChangeListener | null = null

export function setCerudendMigrationJournalChangeListener(
  listener: JournalChangeListener | null
): void {
  journalChangeListener = listener
}

const journals = createMigrationJournalDirectory({
  directoryName: 'cerudend-migration-cutovers',
  // A manifest carries catalog rows and dormant session state, never scrollback bytes.
  maxFileBytes: 16 * 1024 * 1024,
  parse: parseCerudendMigrationSourceCutover,
  unreadable: (detail) => new CerudendMigrationCutoverJournalUnreadableError(detail),
  onChange: (userDataPath) => journalChangeListener?.(userDataPath)
})

export function cerudendMigrationCutoverJournalDirectory(userDataPath: string): string {
  return journals.directory(userDataPath)
}

/** Never skip an unreadable or untrusted journal. */
export function listCerudendMigrationSourceCutovers(
  userDataPath: string
): CerudendMigrationSourceCutover[] {
  return journals.list(userDataPath)
}

export function findCerudendMigrationSourceCutoverForTarget(
  userDataPath: string,
  sshTargetId: string
): CerudendMigrationSourceCutover | null {
  const chain = listCerudendMigrationCutoverChainForTarget(userDataPath, sshTargetId)
  return chain.at(-1) ?? null
}

/** Oldest first; throws unless the target's journals form one chain of delta moves. */
export function listCerudendMigrationCutoverChainForTarget(
  userDataPath: string,
  sshTargetId: string
): CerudendMigrationSourceCutover[] {
  const matches = listCerudendMigrationSourceCutovers(userDataPath).filter(
    (cutover) => cutover.sshTargetId === sshTargetId
  )
  return orderMigrationJournalChain(
    matches,
    (detail) => new CerudendMigrationCutoverJournalUnreadableError(detail),
    `SSH target ${sshTargetId}`
  )
}

/** Flush before returning so later fence writes always have a durable journal. */
export function writeCerudendMigrationSourceCutover(
  userDataPath: string,
  cutover: CerudendMigrationSourceCutover
): void {
  const parsed = parseCerudendMigrationSourceCutover(cutover)
  const existing = listCerudendMigrationSourceCutovers(userDataPath)
  // Finished retained cutovers can wait two releases; only in-flight journals count toward the bound.
  const inFlight = existing.filter(
    (entry) => entry.phase !== 'source-retired' && !isRetainedCerudendMigrationSourceCutover(entry)
  )
  if (
    !existing.some((entry) => entry.migrationId === parsed.migrationId) &&
    inFlight.length >= MAX_CERUDEND_MIGRATION_SOURCE_CUTOVERS
  ) {
    throw new Error('cerudend_migration_cutover_capacity_exceeded')
  }
  journals.write(userDataPath, parsed)
}

export function removeCerudendMigrationSourceCutover(
  userDataPath: string,
  migrationId: string
): void {
  journals.remove(userDataPath, migrationId)
}

export function removeCerudendMigrationJournalsForDestination(
  userDataPath: string,
  sshTargetId: string,
  environmentId: string
): void {
  for (const cutover of listCerudendMigrationSourceCutovers(userDataPath)) {
    if (cutover.sshTargetId === sshTargetId && cutover.destinationEnvironmentId === environmentId) {
      removeCerudendMigrationSourceCutover(userDataPath, cutover.migrationId)
    }
  }
}
