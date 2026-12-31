// Validate blob contents before commit; install only advertised kinds after durable commit.
import { servesWslMovedPaneHistory } from '../../../cerudend/migration/cerudend-migration-wsl-destination'
import { readFileSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import type { CerudendMigrationBlobKind } from '../../../../shared/cerudend-migration/cerudend-migration-blob-transfer'
import type { CerudendMigrationManifest } from '../../../../shared/cerudend-migration/cerudend-migration-manifest'
import {
  CERUDEND_MIGRATION_TERMINAL_RESTORE_HINTS_KEY,
  parseCerudendMigrationTerminalRestoreHintsText,
  type CerudendMigrationTerminalRestoreHint
} from '../../../../shared/cerudend-migration/cerudend-migration-terminal-restore-hints'
import { syncDirectoryDurablySync } from '../../../filesystem/durable-file-write'
import {
  getCerudendMigrationReceivedBlobPath,
  stagedCerudendMigrationBlobFiles
} from './cerudend-migration-blob-staging'
import {
  cerudendMigrationStagingKey,
  type CerudendMigrationRequestIdentity
} from './cerudend-migration-staged-file'
import {
  assertCerudendMigrationShellHistoryValid,
  installCerudendMigrationShellHistory
} from '../terminal-history/cerudend-shell-history-installer'
import {
  assertCerudendMigrationTerminalHistoryValid,
  installCerudendMigrationTerminalHistory
} from '../terminal-history/cerudend-terminal-history-installer'
import type {
  CerudendTerminalRestoreHintPlacement,
  CerudendTerminalRestoreHintStore
} from '../terminal-history/cerudend-terminal-restore-hint-store'

type CerudendMigrationStagedBlobFile = {
  key: string
  path: string
  manifest: CerudendMigrationManifest
}

type CerudendMigrationBlobContentCheck = (file: CerudendMigrationStagedBlobFile) => void

const UTF8 = new TextDecoder('utf-8', { fatal: true })

const BLOB_CONTENT_CHECKS: Partial<
  Record<CerudendMigrationBlobKind, CerudendMigrationBlobContentCheck>
> = {
  'terminal-restore-hints': ({ path }) => {
    parseCerudendMigrationTerminalRestoreHintsText(decodeUtf8(readFileSync(path)))
  },
  'shell-history': ({ key, path, manifest }) => {
    assertCerudendMigrationShellHistoryValid(key, path, manifest.payload)
  },
  'terminal-history': ({ key, path, manifest }) => {
    assertCerudendMigrationTerminalHistoryValid(key, path, manifest)
  }
}

/** Reject malformed content before commit while the source still owns everything. */
export function assertCerudendMigrationBlobContentsValid(
  manifest: CerudendMigrationManifest,
  root: string
): void {
  for (const { descriptor, path } of stagedCerudendMigrationBlobFiles(manifest, root)) {
    const check = BLOB_CONTENT_CHECKS[descriptor.blobKind]
    if (!check) {
      continue
    }
    try {
      check({ key: descriptor.key, path, manifest })
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error)
      throw new Error(`cerudend_migration_blob_content_invalid:${descriptor.blobKind}:${reason}`)
    }
  }
}

export type CerudendMigrationBlobInstall = {
  migration: CerudendMigrationRequestIdentity
  root: string
  terminalRestoreHints: CerudendTerminalRestoreHintStore
  /** This host's getHistoryRoot(). */
  shellHistoryRoot: string
  /** This host's `getDaemonHistoryDir()`, where its terminals' checkpoints live. */
  terminalHistoryRoot: string
  /** The shell binary a new pane on this host would actually run. */
  paneShellPath: () => string
  /** Defer without runtime evidence: shells surviving a restart could overwrite installed history. */
  worktreeHasLiveShells?: (worktreeId: string) => boolean
  deferredShellHistoryWorktreeIds: Set<string>
  paneWorktreeId: (paneKey: string) => string | null
  /** The workspace's folder on this host, or null when it is not here. */
  workspacePath: (worktreeId: string) => string | null
  now: number
}

/** Retain failed blobs for retry; installed-migration markers prevent consumed hints from reviving. */
export function installCerudendMigrationReceivedBlobs(install: CerudendMigrationBlobInstall): void {
  let firstError: unknown = null
  // Keep failures independent so other blob kinds can still install.
  for (const installKind of [
    installTerminalRestoreHints,
    installShellHistory,
    removeImportedAutomationRunHistory
  ]) {
    try {
      installKind(install)
    } catch (error) {
      firstError ??= error
    }
  }
  if (firstError !== null) {
    throw firstError
  }
}

// The durable commit already holds these runs; the blob only served that commit.
function removeImportedAutomationRunHistory(install: CerudendMigrationBlobInstall): void {
  rmSync(
    getCerudendMigrationReceivedBlobPath(install.root, install.migration, {
      blobKind: 'automation-run-history',
      key: 'migration'
    }),
    { force: true }
  )
}

/** A failure keeps the blob for the next install; callers serialize these so two never race on one blob. */
export async function installCerudendMigrationReceivedTerminalHistory(
  install: CerudendMigrationBlobInstall
): Promise<void> {
  // Only a WSL host advertises terminal history, so no other destination should hold any.
  if (!servesWslMovedPaneHistory()) {
    return
  }
  await installCerudendMigrationTerminalHistory({
    migration: install.migration,
    root: install.root,
    historyRoot: install.terminalHistoryRoot,
    paneWorktreeId: install.paneWorktreeId,
    workspacePath: install.workspacePath,
    now: install.now
  })
}

function installShellHistory(install: CerudendMigrationBlobInstall): void {
  if (!install.worktreeHasLiveShells) {
    return
  }
  installCerudendMigrationShellHistory({
    migration: install.migration,
    root: install.root,
    historyRoot: install.shellHistoryRoot,
    paneShellPath: install.paneShellPath,
    worktreeHasLiveShells: install.worktreeHasLiveShells,
    deferredWorktreeIds: install.deferredShellHistoryWorktreeIds,
    now: install.now
  })
}

function installTerminalRestoreHints(install: CerudendMigrationBlobInstall): void {
  const path = getCerudendMigrationReceivedBlobPath(install.root, install.migration, {
    blobKind: 'terminal-restore-hints',
    key: CERUDEND_MIGRATION_TERMINAL_RESTORE_HINTS_KEY
  })
  let bytes: Buffer
  try {
    bytes = readFileSync(path)
  } catch {
    return
  }
  const migrationKey = cerudendMigrationStagingKey(install.migration)
  if (!install.terminalRestoreHints.hasInstalledMigration(migrationKey)) {
    try {
      const document = parseCerudendMigrationTerminalRestoreHintsText(decodeUtf8(bytes))
      install.terminalRestoreHints.install(
        { migrationKey, migrationId: install.migration.migrationId },
        placeHints(document.hints, install.paneWorktreeId),
        install.now
      )
    } catch (error) {
      if (!isHintFormatError(error)) {
        throw error
      }
      // Pre-commit validation passed; damaged hints can only fall back to the default folder now.
      console.error(
        `[cerudend-migration] dropped unreadable terminal restore hints for ${install.migration.migrationId}:`,
        error
      )
    }
  }
  rmSync(path, { force: true })
  syncDirectoryDurablySync(dirname(path))
}

// Drop hints whose panes have no worktree on this host.
function placeHints(
  hints: readonly CerudendMigrationTerminalRestoreHint[],
  paneWorktreeId: (paneKey: string) => string | null
): CerudendTerminalRestoreHintPlacement[] {
  return hints.flatMap((hint) => {
    const worktreeId = paneWorktreeId(hint.paneKey)
    return worktreeId ? [{ ...hint, worktreeId }] : []
  })
}

function decodeUtf8(bytes: Buffer): string {
  try {
    return UTF8.decode(bytes)
  } catch {
    throw new Error('cerudend_migration_terminal_restore_hints_not_utf8')
  }
}

function isHintFormatError(error: unknown): boolean {
  return error instanceof Error && error.message.startsWith('cerudend_migration_terminal_restore_')
}
