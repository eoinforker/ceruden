import { join } from 'node:path'
import type {
  AcpRegistryCatalogItem,
  AcpRegistryCatalogSnapshot,
  AcpRegistryDocument,
  AcpRegistryInstalledRecord,
  AcpRegistryInstallRequest,
  AcpRegistryInstallResult,
  AcpRegistryRemoveResult
} from '../../../shared/acp/acp-registry-types'
import {
  mapRegistryIdToCerudenAgent,
  resolveAcpRegistryLaunches
} from '../../../shared/acp/acp-registry-catalog'
import { getProfileUserDataPath } from '../../ceruden-profiles/profile-storage-paths'
import { detectInstalledAgents } from '../../preflight/installed-agent-detection'
import { acpRegistryTarget } from './acp-registry-catalog'
import { AcpRegistryClient, type AcpRegistryClientOptions } from './acp-registry-client'
import {
  installAcpRegistryAgent,
  readInstalledAcpRegistryAgents,
  removeAcpRegistryAgent,
  type AcpRegistrySettingsStore
} from './acp-registry-installer'

export function buildAcpRegistryCatalogItems(options: {
  document: AcpRegistryDocument
  hostTarget: string | null
  installedRecords: readonly AcpRegistryInstalledRecord[]
  detectedCerudenAgents: ReadonlySet<string>
}): AcpRegistryCatalogItem[] {
  const installedById = new Map(options.installedRecords.map((record) => [record.id, record]))
  return options.document.agents.map((entry) => {
    const { distributions, launchesByDistribution, recommendedLaunch } = resolveAcpRegistryLaunches(
      entry,
      options.hostTarget
    )
    const cerudenAgentId = mapRegistryIdToCerudenAgent(entry.id)
    const installedRecord = installedById.get(entry.id)
    const detectedInCeruden = cerudenAgentId
      ? options.detectedCerudenAgents.has(cerudenAgentId)
      : false
    return {
      entry,
      distributions,
      recommendedLaunch,
      launchesByDistribution,
      ...(cerudenAgentId ? { cerudenAgentId } : {}),
      installed: Boolean(installedRecord),
      ...(installedRecord ? { installedRecord } : {}),
      detectedInCeruden
    }
  })
}

export class AcpRegistryService {
  private readonly client: AcpRegistryClient
  private readonly resolveUserDataPath: () => string
  private readonly resolveHostTarget: () => string | null
  private readonly detectAgents: (store?: AcpRegistrySettingsStore) => Promise<ReadonlySet<string>>

  constructor(
    options: {
      client?: AcpRegistryClient
      clientOptions?: AcpRegistryClientOptions
      userDataPath?: () => string
      hostTarget?: () => string | null
      detectAgents?: (store?: AcpRegistrySettingsStore) => Promise<ReadonlySet<string>>
    } = {}
  ) {
    this.resolveUserDataPath = options.userDataPath ?? getProfileUserDataPath
    this.resolveHostTarget = options.hostTarget ?? acpRegistryTarget
    this.client =
      options.client ??
      new AcpRegistryClient({
        cacheFilePath: () => join(this.resolveUserDataPath(), 'acp-registry', 'catalog-cache.json'),
        ...options.clientOptions
      })
    this.detectAgents =
      options.detectAgents ??
      (async (store) => {
        try {
          const settings = store?.getSettings()
          const detected = await detectInstalledAgents(undefined, {
            disabledTuiAgents: settings?.disabledTuiAgents,
            agentCmdOverrides: settings?.agentCmdOverrides,
            useCachedPathOnly: true
          })
          return new Set(detected)
        } catch {
          return new Set()
        }
      })
  }

  async getCatalog(
    options: {
      forceRefresh?: boolean
      store?: AcpRegistrySettingsStore
      signal?: AbortSignal
    } = {}
  ): Promise<AcpRegistryCatalogSnapshot> {
    const userDataPath = this.resolveUserDataPath()
    const hostTarget = this.resolveHostTarget()
    const [fetched, installedRecords, detectedCerudenAgents] = await Promise.all([
      this.client.fetchCatalog({ forceRefresh: options.forceRefresh, signal: options.signal }),
      readInstalledAcpRegistryAgents(userDataPath),
      this.detectAgents(options.store)
    ])

    const items = buildAcpRegistryCatalogItems({
      document: fetched.document,
      hostTarget,
      installedRecords,
      detectedCerudenAgents
    })

    return {
      version: fetched.document.version,
      source: fetched.source,
      offline: fetched.offline,
      fetchedAt: fetched.fetchedAt,
      hostTarget,
      ...(fetched.error ? { error: fetched.error } : {}),
      items
    }
  }

  async install(
    request: AcpRegistryInstallRequest,
    store?: AcpRegistrySettingsStore,
    signal?: AbortSignal
  ): Promise<AcpRegistryInstallResult> {
    const fetched = await this.client.fetchCatalog({ signal })
    const entry = fetched.document.agents.find((candidate) => candidate.id === request.id)
    if (!entry) {
      return {
        ok: false,
        error: `Agent "${request.id}" was not found in the ACP Registry.`
      }
    }
    const detectedCerudenAgents = await this.detectAgents(store)
    return installAcpRegistryAgent({
      entry,
      distributionKind: request.distributionKind,
      preparePackage: request.preparePackage,
      userDataPath: this.resolveUserDataPath(),
      store,
      detectedCerudenAgents,
      hostTarget: this.resolveHostTarget(),
      signal
    })
  }

  async remove(id: string, store?: AcpRegistrySettingsStore): Promise<AcpRegistryRemoveResult> {
    return removeAcpRegistryAgent({
      id,
      userDataPath: this.resolveUserDataPath(),
      store
    })
  }
}

let sharedService: AcpRegistryService | null = null

export function getAcpRegistryService(): AcpRegistryService {
  return (sharedService ??= new AcpRegistryService())
}
