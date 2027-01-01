import { execFile } from 'node:child_process'
import { rm } from 'node:fs/promises'
import { promisify } from 'node:util'
import { resolveExecutableCommandAsync } from '../../../shared/shell/command-resolution/node-cli-command-async-resolution'
import type { GlobalSettings } from '../../../shared/settings/global-settings-types'
import {
  mapRegistryIdToCerudenAgent,
  type AcpRegistryDistributionKind,
  type AcpRegistryEntry,
  type AcpRegistryInstalledRecord,
  type AcpRegistryInstallResult,
  type AcpRegistryRemoveResult
} from '../../../shared/acp/acp-registry-types'
import {
  formatAcpLaunchCommand,
  resolveAcpRegistryLaunches,
  resolveAcpRegistryLaunchSpecForKind
} from '../../../shared/acp/acp-registry-catalog'
import { getMainHttpClient } from '../../network/http-client'
import { downloadAndExtractAcpBinary } from './acp-registry-archive'
import { acpRegistryTarget } from './acp-registry-catalog'
import {
  acpRegistryBinaryInstallRoot,
  readInstalledAcpRegistryAgents,
  writeInstalledAcpRegistryAgents
} from './acp-registry-installed-store'

export { readInstalledAcpRegistryAgents } from './acp-registry-installed-store'

const execFileAsync = promisify(execFile)
const RUNNER_CHECK_TIMEOUT_MS = 8_000

export type AcpRegistrySettingsStore = {
  getSettings(): Pick<GlobalSettings, 'disabledTuiAgents' | 'agentCmdOverrides' | 'agentDefaultEnv'>
  updateSettings(
    updates: Partial<
      Pick<GlobalSettings, 'disabledTuiAgents' | 'agentCmdOverrides' | 'agentDefaultEnv'>
    >,
    options?: { notifyListeners?: boolean }
  ): unknown
}

async function checkPackageRunnerAvailable(
  runner: 'npx' | 'uvx',
  platform: NodeJS.Platform
): Promise<boolean> {
  const resolved = await resolveExecutableCommandAsync(runner, { platform }).catch(() => null)
  if (!resolved) {
    return false
  }
  await execFileAsync(resolved, ['--version'], {
    shell: false,
    timeout: RUNNER_CHECK_TIMEOUT_MS,
    windowsHide: true
  }).catch(() => undefined)
  return true
}

export async function installAcpRegistryAgent(options: {
  entry: AcpRegistryEntry
  distributionKind?: AcpRegistryDistributionKind
  preparePackage?: boolean
  userDataPath: string
  store?: AcpRegistrySettingsStore
  detectedCerudenAgents?: ReadonlySet<string>
  hostTarget?: string | null
  platform?: NodeJS.Platform
  fetcher?: (url: string, init?: RequestInit) => Promise<Response>
  signal?: AbortSignal
  now?: () => number
}): Promise<AcpRegistryInstallResult> {
  const platform = options.platform ?? process.platform
  const hostTarget = options.hostTarget !== undefined ? options.hostTarget : acpRegistryTarget()
  const fetcher = options.fetcher ?? ((url, init) => getMainHttpClient().fetch(url, init))
  const now = options.now ?? (() => Date.now())

  const { entry } = options
  const launchSpec = options.distributionKind
    ? resolveAcpRegistryLaunchSpecForKind(entry, options.distributionKind, hostTarget)
    : resolveAcpRegistryLaunches(entry, hostTarget).recommendedLaunch

  if (!launchSpec) {
    return { ok: false, error: `${entry.name} does not publish a compatible distribution.` }
  }
  if (!launchSpec.supportedOnHost) {
    return {
      ok: false,
      error: launchSpec.unsupportedReason ?? `${entry.name} is not supported on this platform.`
    }
  }

  const warnings: string[] = []
  let finalCommand = launchSpec.command
  const finalArgs = [...launchSpec.args]
  const finalEnv = { ...launchSpec.env }
  let binaryPath: string | undefined
  let setupCommand: string | undefined

  if (launchSpec.distributionKind === 'binary') {
    if (!launchSpec.archiveUrl || !launchSpec.binaryMember) {
      return { ok: false, error: `${entry.name} binary metadata is incomplete.` }
    }
    try {
      binaryPath = await downloadAndExtractAcpBinary({
        agentId: entry.id,
        version: entry.version,
        archiveUrl: launchSpec.archiveUrl,
        archiveSha256: launchSpec.archiveSha256,
        binaryMember: launchSpec.binaryMember,
        userDataPath: options.userDataPath,
        fetcher,
        signal: options.signal
      })
      finalCommand = binaryPath
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : `Failed to install ${entry.name}.`
      }
    }
  } else if (options.preparePackage !== false) {
    const runner = launchSpec.distributionKind
    const available = await checkPackageRunnerAvailable(runner, platform)
    if (!available) {
      warnings.push(
        runner === 'npx'
          ? 'Node.js (npx) was not found on PATH. Install Node.js before launching this agent.'
          : 'uv (uvx) was not found on PATH. Install uv before launching this agent.'
      )
      setupCommand =
        runner === 'npx'
          ? 'node --version && npx --version'
          : 'curl -LsSf https://astral.sh/uv/install.sh | sh'
    }
  }

  const displayCommand = formatAcpLaunchCommand(finalCommand, finalArgs)
  const cerudenAgentId = mapRegistryIdToCerudenAgent(entry.id)
  let cerudenCommandOverride: string | undefined

  const existing = await readInstalledAcpRegistryAgents(options.userDataPath)
  const previousRecord = existing.find((item) => item.id === entry.id)

  if (options.store && cerudenAgentId) {
    const settings = options.store.getSettings()
    const updates: Partial<
      Pick<GlobalSettings, 'disabledTuiAgents' | 'agentCmdOverrides' | 'agentDefaultEnv'>
    > = {}

    if (settings.disabledTuiAgents.includes(cerudenAgentId)) {
      updates.disabledTuiAgents = settings.disabledTuiAgents.filter((id) => id !== cerudenAgentId)
    }

    const currentOverride = settings.agentCmdOverrides?.[cerudenAgentId]?.trim()
    const ownedPreviousOverride =
      Boolean(previousRecord?.cerudenCommandOverride) &&
      currentOverride === previousRecord?.cerudenCommandOverride
    const alreadyNative = options.detectedCerudenAgents?.has(cerudenAgentId) === true

    if (!currentOverride || ownedPreviousOverride) {
      if (binaryPath) {
        cerudenCommandOverride = binaryPath
      } else if (!alreadyNative && launchSpec.packageSpec) {
        const prefixArgs =
          launchSpec.distributionKind === 'npx'
            ? ['-y', launchSpec.packageSpec]
            : [launchSpec.packageSpec]
        cerudenCommandOverride = formatAcpLaunchCommand(launchSpec.command, prefixArgs)
      }
      if (cerudenCommandOverride) {
        updates.agentCmdOverrides = {
          ...settings.agentCmdOverrides,
          [cerudenAgentId]: cerudenCommandOverride
        }
      }
    }

    if (Object.keys(finalEnv).length > 0) {
      const existingEnv = settings.agentDefaultEnv?.[cerudenAgentId] ?? {}
      updates.agentDefaultEnv = {
        ...settings.agentDefaultEnv,
        [cerudenAgentId]: { ...finalEnv, ...existingEnv }
      }
    }

    if (Object.keys(updates).length > 0) {
      options.store.updateSettings(updates, { notifyListeners: true })
    }
  }

  const record: AcpRegistryInstalledRecord = {
    id: entry.id,
    name: entry.name,
    version: entry.version,
    description: entry.description,
    distributionKind: launchSpec.distributionKind,
    command: finalCommand,
    args: finalArgs,
    env: finalEnv,
    displayCommand,
    ...(binaryPath ? { binaryPath } : {}),
    ...(cerudenAgentId ? { cerudenAgentId } : {}),
    ...(cerudenCommandOverride ? { cerudenCommandOverride } : {}),
    ...(entry.repository ? { repository: entry.repository } : {}),
    ...(entry.website ? { website: entry.website } : {}),
    ...(entry.icon ? { icon: entry.icon } : {}),
    installedAt: now()
  }

  const nextRecords = [...existing.filter((item) => item.id !== entry.id), record].sort((a, b) =>
    a.name.localeCompare(b.name)
  )
  await writeInstalledAcpRegistryAgents(options.userDataPath, nextRecords)

  return {
    ok: true,
    record,
    ...(cerudenAgentId ? { cerudenAgentId } : {}),
    ...(setupCommand ? { setupCommand } : {}),
    ...(warnings.length > 0 ? { warnings } : {})
  }
}

export async function removeAcpRegistryAgent(options: {
  id: string
  userDataPath: string
  store?: AcpRegistrySettingsStore
}): Promise<AcpRegistryRemoveResult> {
  const existing = await readInstalledAcpRegistryAgents(options.userDataPath)
  const record = existing.find((item) => item.id === options.id)
  if (!record) {
    return { ok: true }
  }

  if (options.store && record.cerudenAgentId && record.cerudenCommandOverride) {
    const settings = options.store.getSettings()
    const currentOverride = settings.agentCmdOverrides?.[record.cerudenAgentId]?.trim()
    if (currentOverride === record.cerudenCommandOverride) {
      const nextOverrides = { ...settings.agentCmdOverrides }
      delete nextOverrides[record.cerudenAgentId]
      options.store.updateSettings({ agentCmdOverrides: nextOverrides }, { notifyListeners: true })
    }
  }

  if (record.binaryPath) {
    await rm(acpRegistryBinaryInstallRoot(options.userDataPath, record.id), {
      recursive: true,
      force: true
    }).catch(() => undefined)
  }

  await writeInstalledAcpRegistryAgents(
    options.userDataPath,
    existing.filter((item) => item.id !== options.id)
  )
  return { ok: true }
}
