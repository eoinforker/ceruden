/** How this copy of Ceruden was installed; decides the last step the user takes to delete the app. */
export type CerudenUninstallInstallKind =
  | 'mac-app'
  | 'mac-homebrew'
  | 'windows-installer'
  | 'linux-appimage'
  | 'linux-package'
  | 'unknown'

/** One part of the cleanup, run in this order. */
export type CerudenUninstallStep =
  | 'agent-hooks'
  | 'cli-command'
  | 'background-service'
  | 'hook-scripts'
  | 'ssh-hosts'
  | 'terminal-daemon'

export const CERUDEN_UNINSTALL_STEPS: readonly CerudenUninstallStep[] = [
  'agent-hooks',
  'cli-command',
  'background-service',
  'hook-scripts',
  'ssh-hosts',
  // Last, so no other step depends on it; it ends the user's open terminals.
  'terminal-daemon'
]

/**
 * `kept-shared`: another Ceruden build still uses it, so it stays.
 * `needs-user`: Ceruden can't do it from here (an offline SSH host); the entry names what to run.
 */
export type CerudenUninstallEntryState =
  | 'present'
  | 'removed'
  | 'kept-shared'
  | 'needs-user'
  | 'error'

/** A file Ceruden changes; `cerudenData` is set when it sits in Ceruden's own data folder. */
export type CerudenUninstallPath = {
  /** The full path, with the home folder shown as `~`. */
  path: string
  /** `relative` is the part after the account home or the data folder. */
  cerudenData: { kind: 'codex-account' | 'app-data'; relative: string } | null
}

export type CerudenUninstallAgentEntry = {
  agent: string
  /** Every file Ceruden changes or deletes for this agent. */
  paths: CerudenUninstallPath[]
  state: CerudenUninstallEntryState
  /** One short line, e.g. "Permission denied". */
  detail: string | null
}

export type CerudenUninstallHostEntry = {
  hostId: string
  label: string
  connected: boolean
  state: CerudenUninstallEntryState
  detail: string | null
}

export type CerudenUninstallSimpleEntry = {
  /** What the row shows on the right: a path, a command name, or a service label. */
  location: string
  state: CerudenUninstallEntryState
  detail: string | null
  /** Internal, not rendered: the directory the background service units were found in when planned. */
  unitDirectory?: string
}

/** What would change, and after a step runs, what did. Steps with nothing to do are null or empty. */
export type CerudenUninstallPlan = {
  /** Main retains the approved daemon identities for this preview. */
  readonly planId?: string
  installKind: CerudenUninstallInstallKind
  agents: CerudenUninstallAgentEntry[]
  cliCommand: (CerudenUninstallSimpleEntry & { commandName: string }) | null
  backgroundService: CerudenUninstallSimpleEntry | null
  hookScripts: CerudenUninstallSimpleEntry | null
  hosts: CerudenUninstallHostEntry[]
  /** This machine's terminal daemon, present only while one is running; stopping it ends open terminals. */
  terminalDaemon: CerudenUninstallSimpleEntry | null
  /** Set when another Ceruden build (stable, RC or dev) still uses the shared hooks. */
  otherCerudenBuildName: string | null
  /** The app bundle, AppImage or install folder to reveal, when there is one. */
  appPath: string | null
  /** The command that deletes the app when the OS needs one (Homebrew, apt, dnf). */
  removeAppCommand: string | null
}

export type CerudenUninstallCommitPlanResult =
  | { status: 'committed'; plan: CerudenUninstallPlan }
  | { status: 'reconfirm'; plan: CerudenUninstallPlan }

export type CerudenUninstallRunStepArgs = {
  step: CerudenUninstallStep
  /** Retry only these agents or hosts. */
  only?: string[]
}

export type CerudenUninstallFinishAction = 'quit' | 'reveal-app' | 'open-windows-uninstaller'
