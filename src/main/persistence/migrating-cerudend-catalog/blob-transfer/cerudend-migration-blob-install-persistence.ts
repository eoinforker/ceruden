import { CERUDEND_MIGRATION_BLOB_KIND_CONTRACTS } from '../../../../shared/cerudend-migration/cerudend-migration-blob-transfer'
import type { CerudendMigrationManifest } from '../../../../shared/cerudend-migration/cerudend-migration-manifest'
import type { PersistedState } from '../../../../shared/ceruden-profiles/persisted-state-types'
import { resolveTerminalWorkspacePath } from '../../../../shared/shell/launch/terminal-startup-cwd'
import { parsePaneKey } from '../../../../shared/workspace-layout/stable-pane-id'
import { getDaemonHistoryDir } from '../../../daemon/launch/daemon-launch-paths'
import { getHistoryRoot } from '../../../pty/history/terminal-history-paths'
import type { StoreRuntimeState } from '../../loading-store/store-runtime-state'
import {
  findCerudendMigrationImportReceipt,
  isCerudendMigrationCommitDurable
} from '../catalog-commit/cerudend-catalog-receipt-ledger'
import {
  installCerudendMigrationReceivedBlobs,
  installCerudendMigrationReceivedTerminalHistory,
  type CerudendMigrationBlobInstall
} from './cerudend-migration-blob-installers'
import { listCerudendMigrationReceivedBlobNames } from './cerudend-migration-blob-staging'
import {
  cerudendMigrationStagingKey,
  type CerudendMigrationRequestIdentity
} from './cerudend-migration-staged-file'

type CerudendMigrationBlobInstallRuntime = Pick<
  StoreRuntimeState,
  | 'state'
  | 'cerudendMigrationBlobRoot'
  | 'cerudendTerminalRestoreHints'
  | 'paneShellPath'
  | 'deferredShellHistoryWorktreeIds'
  | 'writeGeneration'
  | 'lastDurableWriteGeneration'
  | 'cerudendMigrationCommitWriteGenerations'
>

type ClockOptions = { now?: () => Date }
type InstallOptions = ClockOptions & {
  /** Defer history installation while shells run in its worktree. */
  worktreeHasLiveShells?: (worktreeId: string) => boolean
}

const cerudendMigrationBlobInstallContext = Symbol('CerudendMigrationBlobInstallPersistence')
type CerudendMigrationBlobInstallContext = {
  runtime: CerudendMigrationBlobInstallRuntime
  /** One terminal-history install at a time, so two never race on a blob; it never rejects. */
  terminalHistoryInstalls: Promise<void>
  /** Migrations queued but not started: a repeated trigger (state polls) adds no second install. */
  queuedTerminalHistory: Set<string>
}

export class CerudendMigrationBlobInstallPersistence {
  readonly [cerudendMigrationBlobInstallContext]: CerudendMigrationBlobInstallContext

  constructor(runtime: CerudendMigrationBlobInstallRuntime) {
    this[cerudendMigrationBlobInstallContext] = {
      runtime,
      terminalHistoryInstalls: Promise.resolve(),
      queuedTerminalHistory: new Set()
    }
  }

  /** Settles once every terminal-history install queued so far has finished or failed. */
  whenCerudendMigrationTerminalHistoryInstalled(): Promise<void> {
    return this[cerudendMigrationBlobInstallContext].terminalHistoryInstalls
  }

  /** Wait for durable commit or a restart could lose both the catalog and its consumed blobs. */
  installCerudendMigrationReceivedBlobs(
    manifest: CerudendMigrationManifest,
    options: InstallOptions = {}
  ): void {
    const receipt = findCerudendMigrationImportReceipt(
      this[cerudendMigrationBlobInstallContext].runtime.state,
      manifest
    )
    if (receipt?.manifestSha256 !== manifest.manifestSha256) {
      return
    }
    installCommitted(this[cerudendMigrationBlobInstallContext], manifest, options)
  }

  /** Recover interrupted installs; disk-loaded receipts already prove durability. */
  installPendingCerudendMigrationReceivedBlobs(options: InstallOptions = {}): void {
    const context = this[cerudendMigrationBlobInstallContext]
    const { runtime } = context
    for (const receipt of [
      ...(runtime.state.cerudendMigrationImportReceipts ?? []),
      ...(runtime.state.cerudendMigrationEvictedReceipts ?? [])
    ]) {
      try {
        installCommitted(context, receipt, options)
      } catch (error) {
        console.error(
          `[cerudend-migration] installing received blobs for ${receipt.migrationId} failed:`,
          error
        )
      }
    }
  }

  /** Only the runtime installs pending shell history. */
  hasPendingCerudendMigrationShellHistory(): boolean {
    const { runtime } = this[cerudendMigrationBlobInstallContext]
    return [
      ...(runtime.state.cerudendMigrationImportReceipts ?? []),
      ...(runtime.state.cerudendMigrationEvictedReceipts ?? [])
    ].some((receipt) =>
      listCerudendMigrationReceivedBlobNames(
        runtime.cerudendMigrationBlobRoot,
        receipt,
        'shell-history'
      ).some((key) => CERUDEND_MIGRATION_BLOB_KIND_CONTRACTS['shell-history'].key.test(key))
    )
  }

  installDeferredCerudendMigrationShellHistory(
    worktreeId: string,
    options: InstallOptions = {}
  ): void {
    const { runtime } = this[cerudendMigrationBlobInstallContext]
    if (runtime.deferredShellHistoryWorktreeIds.has(worktreeId)) {
      this.installPendingCerudendMigrationReceivedBlobs(options)
    }
  }

  /** Read without consuming. */
  peekCerudendMigrationTerminalRestoreHint(
    paneKey: string,
    worktreeId: string,
    options: ClockOptions = {}
  ): string | null {
    return this[cerudendMigrationBlobInstallContext].runtime.cerudendTerminalRestoreHints.peek(
      paneKey,
      worktreeId,
      clock(options)
    )
  }

  /** Consume after spawn, even if it used a different cwd. */
  consumeCerudendMigrationTerminalRestoreHint(paneKey: string, options: ClockOptions = {}): void {
    this[cerudendMigrationBlobInstallContext].runtime.cerudendTerminalRestoreHints.consume(
      paneKey,
      clock(options)
    )
  }
}

function installCommitted(
  context: CerudendMigrationBlobInstallContext,
  migration: CerudendMigrationRequestIdentity,
  options: InstallOptions
): void {
  if (!isCerudendMigrationCommitDurable(context.runtime, migration)) {
    return
  }
  const install = blobInstall(context.runtime, migration, options)
  queueTerminalHistoryInstall(context, install)
  installCerudendMigrationReceivedBlobs(install)
}

function queueTerminalHistoryInstall(
  context: CerudendMigrationBlobInstallContext,
  install: CerudendMigrationBlobInstall
): void {
  const key = cerudendMigrationStagingKey(install.migration)
  if (context.queuedTerminalHistory.has(key)) {
    return
  }
  context.queuedTerminalHistory.add(key)
  context.terminalHistoryInstalls = context.terminalHistoryInstalls.then(async () => {
    context.queuedTerminalHistory.delete(key)
    try {
      await installCerudendMigrationReceivedTerminalHistory(install)
    } catch (error) {
      console.error(
        `[cerudend-migration] installing terminal history for ${install.migration.migrationId} failed:`,
        error
      )
    }
  })
}

function blobInstall(
  runtime: CerudendMigrationBlobInstallRuntime,
  migration: CerudendMigrationRequestIdentity,
  options: InstallOptions
): CerudendMigrationBlobInstall {
  return {
    migration,
    root: runtime.cerudendMigrationBlobRoot,
    terminalRestoreHints: runtime.cerudendTerminalRestoreHints,
    shellHistoryRoot: getHistoryRoot(),
    terminalHistoryRoot: getDaemonHistoryDir(),
    paneShellPath: () => runtime.paneShellPath(runtime.state.settings?.terminalDefaultShell),
    worktreeHasLiveShells: options.worktreeHasLiveShells,
    deferredShellHistoryWorktreeIds: runtime.deferredShellHistoryWorktreeIds,
    paneWorktreeId: (paneKey) => findPaneWorktreeId(runtime.state, paneKey),
    workspacePath: (worktreeId) => findWorkspacePath(runtime.state, worktreeId),
    now: clock(options)
  }
}

function clock(options: ClockOptions): number {
  return (options.now ?? (() => new Date()))().getTime()
}

// Same root a new terminal in this workspace opens at.
function findWorkspacePath(state: PersistedState, worktreeId: string): string | null {
  return resolveTerminalWorkspacePath(
    worktreeId,
    (id) => state.folderWorkspaces.find((folder) => folder.id === id)?.folderPath
  )
}

// The commit merged the moved session in with its worktree ids unchanged.
function findPaneWorktreeId(state: PersistedState, paneKey: string): string | null {
  const tabId = parsePaneKey(paneKey)?.tabId
  if (!tabId) {
    return null
  }
  const sessions = [state.workspaceSession, ...Object.values(state.workspaceSessionsByHostId ?? {})]
  for (const session of sessions) {
    for (const [worktreeId, tabs] of Object.entries(session?.tabsByWorktree ?? {})) {
      if (tabs.some((tab) => tab.id === tabId)) {
        return worktreeId
      }
    }
  }
  return null
}
