import { mergeGitConfigEnvProtocol } from '../../../shared/git/commands/git-credential-prompt-env'
import { restoreManagedDataAccountEnvironment } from '../../../shared/agent-launch/environment/managed-data-account-environment'
import { CERUDEN_IMAGE_PROTOCOL_ENV } from '../../../shared/terminal/images/terminal-image-protocol'
import { removeAppImageRuntimeEnv } from '../../pty/shell-startup/appimage-terminal-env'
import { removeChromiumDisabledSessionBus } from '../../pty/shell-startup/chromium-session-bus-env'
import { removeChromiumCrashpadPipeName } from '../../pty/shell-startup/chromium-crashpad-pipe-env'
import { stripInheritedBuildModeEnv } from '../../pty/shell-startup/build-mode-env'
import { stripPiProcessOwnerEnv } from '../../pty/shell-startup/pi-process-owner-env'
import { removeInheritedNoColor } from '../../pty/shell-startup/terminal-color-env'
import { stampInheritedTmuxEnv } from '../../pty/shell-startup/inherited-tmux-env'
import { isWindowsGitBashShellPath } from '../../pty/shell-startup/git-bash'
import { applyScrubSafeAgentEnvAliases } from '../../../shared/agent-hook-listener/transport/agent-hook-scrub-safe-env'
import { removeUnspecifiedPaneIdentityEnv } from './local-pty-launch-context'
import type { LocalPtyLaunchPlan } from './local-pty-launch-plan'
import type { LocalPtyProviderOptions } from './local-pty-provider-types'
import type { PtySpawnOptions } from '../pty/provider-contract'
import { stripInheritedAgentSessionEnv } from '../../../shared/agent-launch/startup/parent-agent-session-env'
import { allocateWorktreePortBase } from '../../workspace-hooks/setup-hook-env-vars'

function applyWorktreePortAllocationEnv(
  targetEnv: Record<string, string>,
  explicitEnv: Record<string, string> | undefined,
  cwd: string
): Record<string, string> {
  const portSeed =
    explicitEnv?.CERUDEN_WORKTREE_ID ||
    explicitEnv?.CERUDEN_WORKSPACE_ID ||
    targetEnv.CERUDEN_WORKTREE_ID ||
    targetEnv.CERUDEN_WORKSPACE_ID ||
    cwd
  if (!portSeed) {
    return targetEnv
  }
  const portBase = String(allocateWorktreePortBase(portSeed))
  // Fresh per-worktree port block; preserve explicit caller overrides and any user-set PORT.
  targetEnv.CERUDEN_PORT_BASE = explicitEnv?.CERUDEN_PORT_BASE ?? portBase
  targetEnv.CONDUCTOR_PORT = explicitEnv?.CONDUCTOR_PORT ?? portBase
  return targetEnv
}

/** Pane ownership must be fresh even when Ceruden itself was launched inside an agent. */
export function buildLocalPtySpawnEnvironment(args: {
  id: string
  spawn: PtySpawnOptions
  getOptions: () => LocalPtyProviderOptions
  plan: LocalPtyLaunchPlan
}): Record<string, string> | Promise<Record<string, string>> {
  const { id, spawn, getOptions, plan } = args
  const spawnEnv = buildInheritedLocalPtyEnvironment(spawn.env, spawn.envToDelete)

  // Windows LANG cannot set Python console encoding; PYTHONUTF8 prevents garbled CJK stdio.
  if (process.platform === 'win32') {
    spawnEnv.PYTHONUTF8 ??= '1'
    if (isWindowsGitBashShellPath(plan.shellPath)) {
      // Git login files otherwise cd to HOME instead of the requested terminal cwd.
      spawnEnv.CHERE_INVOKING ??= '1'
    }
  }

  applyWorktreePortAllocationEnv(spawnEnv, spawn.env, plan.cwd)

  if (!getOptions().buildSpawnEnv) {
    return spawnEnv
  }
  const built = getOptions().buildSpawnEnv!(id, spawnEnv, {
    explicitEnv: spawn.env ?? {},
    command: spawn.command,
    launchAgent: spawn.launchAgent,
    codexHomePathOverride: spawn.codexHomePathOverride,
    antigravityAccountPrepared: spawn.antigravityAccountPrepared === true,
    cwd: plan.cwd,
    shellPath: plan.shellPath,
    isWsl: plan.isWslShell,
    wslDistro: plan.launchWslDistro,
    // Main's background starts get the same E9 prep as a passive restore.
    wslPassiveRestore: spawn.wslPassiveRestore === true || spawn.wslBackgroundStart === true
  })
  if (built instanceof Promise) {
    return built.then((resolvedEnv) =>
      applyWorktreePortAllocationEnv(resolvedEnv, spawn.env, plan.cwd)
    )
  }
  return applyWorktreePortAllocationEnv(built, spawn.env, plan.cwd)
}

export function buildInheritedLocalPtyEnvironment(
  explicitEnv: Record<string, string> | undefined,
  envToDelete: readonly string[] = []
): Record<string, string> {
  const inheritedEnv = stripInheritedBuildModeEnv(process.env)
  restoreManagedDataAccountEnvironment(inheritedEnv)
  removeChromiumCrashpadPipeName(inheritedEnv)
  const spawnEnv: Record<string, string> = {
    ...mergeGitConfigEnvProtocol(inheritedEnv, explicitEnv),
    TERM: 'xterm-256color',
    COLORTERM: 'truecolor',
    TERM_PROGRAM: 'Ceruden',
    // TUIs gate features on version; plain-node/test launches lack the app version.
    TERM_PROGRAM_VERSION: process.env.CERUDEN_APP_VERSION ?? '0.0.0-dev',
    // supports-hyperlinks rejects Ceruden by name despite xterm supporting OSC 8; force support.
    FORCE_HYPERLINK: '1'
  } satisfies Record<string, string>
  if (explicitEnv?.[CERUDEN_IMAGE_PROTOCOL_ENV] === undefined) {
    delete spawnEnv[CERUDEN_IMAGE_PROTOCOL_ENV]
  }
  removeUnspecifiedPaneIdentityEnv(spawnEnv, explicitEnv)
  stampInheritedTmuxEnv(spawnEnv, explicitEnv)
  stripPiProcessOwnerEnv(spawnEnv)
  removeAppImageRuntimeEnv(spawnEnv)
  removeChromiumDisabledSessionBus(spawnEnv)
  removeInheritedNoColor(spawnEnv)
  stripInheritedAgentSessionEnv(spawnEnv, { launchEnv: explicitEnv, envToDelete })
  for (const key of envToDelete) {
    delete spawnEnv[key]
  }
  if (explicitEnv?.TERM) {
    spawnEnv.TERM = explicitEnv.TERM
  }
  // Create aliases after stripping/deletion so none outlives its source value.
  applyScrubSafeAgentEnvAliases(spawnEnv)

  spawnEnv.LANG ??= 'en_US.UTF-8'
  return spawnEnv
}

/** App-level env builders can reintroduce deleted keys; enforce isolation after they finish. */
export function enforceLocalPtySpawnEnvironmentOverrides(
  spawn: PtySpawnOptions,
  finalEnv: Record<string, string>
): void {
  stripPiProcessOwnerEnv(finalEnv)
  stripInheritedAgentSessionEnv(finalEnv, {
    launchEnv: spawn.env,
    envToDelete: spawn.envToDelete
  })
  for (const key of spawn.envToDelete ?? []) {
    delete finalEnv[key]
  }
  if (spawn.env?.TERM) {
    finalEnv.TERM = spawn.env.TERM
  }
}
