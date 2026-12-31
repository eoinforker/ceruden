import { access, readdir, rm, rmdir } from 'node:fs/promises'
import { join } from 'node:path'
import {
  getAgentHookConfigPaths,
  type AgentHookInstallStatus
} from '../../shared/agent-hook-listener/configuration/agent-hook-types'
import { isManagedAgentHookTarget } from '../../shared/agent-hook-listener/configuration/managed-agent-hook-targets'
import type { CliInstallStatus } from '../../shared/cli/cli-install-types'
import type { AgentLaunchProfileSettings } from '../../shared/agent-launch/choices/tui-agent-launch-defaults'
import type { ServeServiceRun } from '../../shared/remote-runtime/serve-supervisor/serve-service-unit-removal'
import type {
  CerudenUninstallAgentEntry,
  CerudenUninstallHostEntry,
  CerudenUninstallPlan,
  CerudenUninstallSimpleEntry,
  CerudenUninstallStep
} from '../../shared/uninstall/ceruden-uninstall-types'
import {
  getManagedAgentHookStatuses,
  removeManagedAgentHooks
} from '../agent-hooks/installation/managed-agent-hook-controls'
import {
  findPluginHookFiles,
  removePluginHookFiles,
  type PluginHookRemoval
} from '../agent-hooks/installation/opencode-pi-plugin-hook-files'
import type { CerudenInstallIdentity } from './ceruden-install-identity'
import { forgetClaudeAgentViewMarkers } from '../claude/agent-view/agent-view-uninstall'
import { collapseHomePath } from '../../shared/skills/bundled/bundled-skill-locations'
import { describeCerudenUninstallPath } from './ceruden-uninstall-path-display'
import {
  runBackgroundService,
  runTerminalDaemon,
  serviceEntry,
  terminalDaemonEntry
} from './ceruden-uninstall-background-processes'
import {
  commandStillRegisteredDetail,
  disableHooksFailedDetail,
  hooksStillPresentDetail,
  hostNotConnectedDetail,
  otherBuildUsesHooksDetail,
  otherBuildUsesScriptsDetail,
  stillUsedByAgentsDetail
} from './ceruden-uninstall-detail-copy'
import { cerudenUninstallErrorText as errorText } from './ceruden-uninstall-error-text'

/** What the desktop app supplies to the cleanup. */
export type CerudenUninstallHost = {
  platform: NodeJS.Platform
  homeDir: string
  userDataPath: string
  uid: number
  identity: CerudenInstallIdentity
  /** Persists `agentStatusHooksEnabled: false`, so startup reconciliation cannot reinstall. */
  disableAgentStatusHooks: () => Promise<void>
  /** Where agents' launch settings run them, so hooks installed there are removed too. */
  launchSettings?: AgentLaunchProfileSettings
  /** Null when this host cannot read the `ceruden` command registration. */
  getCliStatus: () => Promise<CliInstallStatus | null>
  removeCli: () => Promise<CliInstallStatus>
  listHosts: () => Promise<CerudenUninstallHostEntry[]>
  removeHostHooks: (hostId: string) => Promise<void>
  runServiceManager?: ServeServiceRun
  isTerminalDaemonLive: () => Promise<boolean>
  /** Ends the daemon and every terminal it runs; throws if one is still running. */
  stopTerminalDaemon: () => Promise<void>
}

const PLUGIN_AGENTS: ReadonlySet<string> = new Set(['opencode', 'pi', 'omp', 'prime-agent'])

function isCerudenOwnedCli(status: CliInstallStatus | null): status is CliInstallStatus {
  return status !== null && (status.state === 'installed' || status.state === 'stale')
}

/** Read-only: lists what Ceruden added outside its own folders. */
export async function buildCerudenUninstallPlan(
  host: CerudenUninstallHost
): Promise<CerudenUninstallPlan> {
  const registryAgents: CerudenUninstallAgentEntry[] = (await getManagedAgentHookStatuses())
    .filter((status) => status.managedHooksPresent)
    .map((status) => ({
      agent: status.agent,
      paths: getAgentHookConfigPaths(status).map((path) =>
        describeCerudenUninstallPath(path, host)
      ),
      state: 'present',
      detail: null
    }))
  const pluginAgents: CerudenUninstallAgentEntry[] = (
    await findPluginHookFiles({ homeDir: host.homeDir, launchSettings: host.launchSettings })
  ).map((entry) => ({
    ...entry,
    paths: entry.paths.map((path) => describeCerudenUninstallPath(path, host)),
    state: 'present',
    detail: null
  }))
  const cli = await host.getCliStatus().catch(() => null)
  const scripts = join(host.homeDir, '.ceruden', 'agent-hooks')
  const scriptsMissing = await access(scripts).catch(() => true)
  return {
    installKind: host.identity.installKind,
    agents: [...registryAgents, ...pluginAgents],
    cliCommand: isCerudenOwnedCli(cli)
      ? {
          commandName: cli.commandName,
          location: cli.commandPath
            ? collapseHomePath(cli.commandPath, host.homeDir)
            : cli.commandName,
          state: 'present',
          detail: null
        }
      : null,
    backgroundService: await serviceEntry(host),
    hookScripts: !scriptsMissing
      ? { location: collapseHomePath(scripts, host.homeDir), state: 'present', detail: null }
      : null,
    hosts: await host.listHosts(),
    terminalDaemon: await terminalDaemonEntry(host),
    otherCerudenBuildName: host.identity.otherCerudenBuildName,
    appPath: host.identity.appPath,
    removeAppCommand: host.identity.removeAppCommand
  }
}

function isPending(
  entry: { state: string },
  only: ReadonlySet<string> | null,
  id: string
): boolean {
  return entry.state !== 'removed' && (only === null || only.has(id))
}

function registryOutcome(
  status: AgentHookInstallStatus | undefined
): Pick<CerudenUninstallAgentEntry, 'state' | 'detail'> {
  if (!status) {
    return { state: 'removed', detail: null }
  }
  if (status.state === 'error' || status.managedHooksPresent) {
    return { state: 'error', detail: status.detail ?? hooksStillPresentDetail() }
  }
  return { state: 'removed', detail: null }
}

async function runAgentHooks(
  plan: CerudenUninstallPlan,
  host: CerudenUninstallHost,
  only: ReadonlySet<string> | null
): Promise<CerudenUninstallAgentEntry[]> {
  const pending = plan.agents.filter((entry) => isPending(entry, only, entry.agent))
  if (pending.length === 0) {
    return plan.agents
  }
  const update = (
    outcome: (
      entry: CerudenUninstallAgentEntry
    ) => Pick<CerudenUninstallAgentEntry, 'state' | 'detail'>
  ): CerudenUninstallAgentEntry[] =>
    plan.agents.map((entry) => (pending.includes(entry) ? { ...entry, ...outcome(entry) } : entry))
  const otherBuild = plan.otherCerudenBuildName
  if (otherBuild) {
    return update(() => ({ state: 'kept-shared', detail: otherBuildUsesHooksDetail(otherBuild) }))
  }
  try {
    await host.disableAgentStatusHooks()
  } catch (error) {
    const detail = disableHooksFailedDetail(errorText(error))
    return update(() => ({ state: 'error', detail }))
  }
  const pluginRemovals = new Map<string, PluginHookRemoval>(
    (
      await removePluginHookFiles({
        homeDir: host.homeDir,
        launchSettings: host.launchSettings,
        agents: pending.map((entry) => entry.agent)
      })
    ).map((removal) => [removal.agent, removal])
  )
  const registryAgents = pending.map((entry) => entry.agent).filter(isManagedAgentHookTarget)
  const statuses = new Map<string, AgentHookInstallStatus>(
    registryAgents.length === 0
      ? []
      : (
          await removeManagedAgentHooks({
            agents: registryAgents,
            launchSettings: host.launchSettings
          })
        ).map((status) => [status.agent, status])
  )
  const claude = statuses.get('claude')
  if (claude && registryOutcome(claude).state === 'removed') {
    await forgetClaudeAgentViewMarkers().catch(() => {})
  }
  return update((entry) => {
    const plugin = pluginRemovals.get(entry.agent)
    if (plugin) {
      return plugin.error
        ? { state: 'error', detail: plugin.error }
        : { state: 'removed', detail: null }
    }
    return PLUGIN_AGENTS.has(entry.agent)
      ? { state: 'removed', detail: null }
      : registryOutcome(statuses.get(entry.agent))
  })
}

async function runCliCommand(
  plan: CerudenUninstallPlan,
  host: CerudenUninstallHost
): Promise<CerudenUninstallPlan['cliCommand']> {
  const entry = plan.cliCommand
  if (!entry || entry.state === 'removed') {
    return entry
  }
  try {
    const status = await host.removeCli()
    return isCerudenOwnedCli(status)
      ? { ...entry, state: 'error', detail: status.detail ?? commandStillRegisteredDetail() }
      : { ...entry, state: 'removed', detail: null }
  } catch (error) {
    return { ...entry, state: 'error', detail: errorText(error) }
  }
}

async function runHookScripts(
  plan: CerudenUninstallPlan,
  host: CerudenUninstallHost
): Promise<CerudenUninstallSimpleEntry | null> {
  const entry = plan.hookScripts
  if (!entry || entry.state === 'removed') {
    return entry
  }
  if (plan.otherCerudenBuildName) {
    return {
      ...entry,
      state: 'kept-shared',
      detail: otherBuildUsesScriptsDetail(plan.otherCerudenBuildName)
    }
  }
  // Hook entries left in an agent's config still call these scripts on every event.
  const stillHooked = plan.agents.filter(
    (agent) => agent.state !== 'removed' && !PLUGIN_AGENTS.has(agent.agent)
  )
  if (stillHooked.length > 0) {
    const names = stillHooked.map((agent) => agent.agent).join(', ')
    return { ...entry, state: 'kept-shared', detail: stillUsedByAgentsDetail(names) }
  }
  try {
    const dir = join(host.homeDir, '.ceruden', 'agent-hooks')
    await rm(dir, { recursive: true, force: true })
    const cerudenDir = join(host.homeDir, '.ceruden')
    if ((await readdir(cerudenDir).catch(() => ['?'])).length === 0) {
      await rmdir(cerudenDir)
    }
    return { ...entry, state: 'removed', detail: null }
  } catch (error) {
    return { ...entry, state: 'error', detail: errorText(error) }
  }
}

async function runSshHosts(
  plan: CerudenUninstallPlan,
  host: CerudenUninstallHost,
  only: ReadonlySet<string> | null
): Promise<CerudenUninstallHostEntry[]> {
  const results: CerudenUninstallHostEntry[] = []
  for (const entry of plan.hosts) {
    if (!isPending(entry, only, entry.hostId)) {
      results.push(entry)
      continue
    }
    // A Retry targets the host, so try it even if it was offline when the plan was built.
    if (!entry.connected && only === null) {
      results.push({ ...entry, state: 'needs-user', detail: hostNotConnectedDetail() })
      continue
    }
    try {
      await host.removeHostHooks(entry.hostId)
      results.push({ ...entry, connected: true, state: 'removed', detail: null })
    } catch (error) {
      results.push({
        ...entry,
        state: entry.connected ? 'error' : 'needs-user',
        detail: errorText(error)
      })
    }
  }
  return results
}

/** Runs one step and returns the whole plan with that step's entries updated. */
export async function runCerudenUninstallStep(
  plan: CerudenUninstallPlan,
  step: CerudenUninstallStep,
  host: CerudenUninstallHost,
  only?: readonly string[]
): Promise<CerudenUninstallPlan> {
  const filter = only && only.length > 0 ? new Set(only) : null
  switch (step) {
    case 'agent-hooks':
      return { ...plan, agents: await runAgentHooks(plan, host, filter) }
    case 'cli-command':
      return { ...plan, cliCommand: await runCliCommand(plan, host) }
    case 'background-service':
      return { ...plan, backgroundService: await runBackgroundService(plan, host) }
    case 'hook-scripts':
      return { ...plan, hookScripts: await runHookScripts(plan, host) }
    case 'ssh-hosts':
      return { ...plan, hosts: await runSshHosts(plan, host, filter) }
    case 'terminal-daemon':
      return { ...plan, terminalDaemon: await runTerminalDaemon(plan, host) }
  }
}
