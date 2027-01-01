import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import {
  ACP_REGISTRY_INDEX_URL,
  type AcpRegistryCatalogSource,
  type AcpRegistryDocument
} from '../../../shared/acp/acp-registry-types'
import { parseAcpRegistryDocument } from '../../../shared/acp/acp-registry-catalog'
import { getMainHttpClient } from '../../network/http-client'
import { ACP_REGISTRY_FALLBACK_DOCUMENT } from './acp-registry-fallback'

const DEFAULT_CACHE_TTL_MS = 15 * 60_000
const DEFAULT_FETCH_TIMEOUT_MS = 10_000

export type AcpRegistryFetchResult = {
  document: AcpRegistryDocument
  source: AcpRegistryCatalogSource
  offline: boolean
  fetchedAt: number | null
  error?: string
}

type DiskCacheEnvelope = {
  fetchedAt: number
  document: unknown
}

export type AcpRegistryClientOptions = {
  registryUrl?: string
  cacheTtlMs?: number
  timeoutMs?: number
  cacheFilePath?: () => string | null
  fetcher?: (url: string, init?: RequestInit) => Promise<Response>
  now?: () => number
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message.trim()) {
    return error.message.trim()
  }
  return 'Could not reach the ACP Registry.'
}

function isDiskCacheEnvelope(value: unknown): value is DiskCacheEnvelope {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof Reflect.get(value, 'fetchedAt') === 'number' &&
    'document' in value
  )
}

export class AcpRegistryClient {
  private readonly registryUrl: string
  private readonly cacheTtlMs: number
  private readonly timeoutMs: number
  private readonly resolveCacheFilePath: () => string | null
  private readonly fetcher: (url: string, init?: RequestInit) => Promise<Response>
  private readonly now: () => number

  private memoryCache: { document: AcpRegistryDocument; fetchedAt: number } | null = null
  private inflight: Promise<AcpRegistryFetchResult> | null = null

  constructor(options: AcpRegistryClientOptions = {}) {
    this.registryUrl = options.registryUrl ?? ACP_REGISTRY_INDEX_URL
    this.cacheTtlMs = options.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS
    this.timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS
    this.resolveCacheFilePath = options.cacheFilePath ?? (() => null)
    this.fetcher = options.fetcher ?? ((url, init) => getMainHttpClient().fetch(url, init))
    this.now = options.now ?? (() => Date.now())
  }

  private isMemoryCacheFresh(): boolean {
    if (!this.memoryCache) {
      return false
    }
    const age = this.now() - this.memoryCache.fetchedAt
    return age >= 0 && age < this.cacheTtlMs
  }

  async fetchCatalog(
    options: {
      forceRefresh?: boolean
      signal?: AbortSignal
    } = {}
  ): Promise<AcpRegistryFetchResult> {
    if (!options.forceRefresh && this.isMemoryCacheFresh() && this.memoryCache) {
      return {
        document: this.memoryCache.document,
        source: 'live',
        offline: false,
        fetchedAt: this.memoryCache.fetchedAt
      }
    }

    if (this.inflight && !options.forceRefresh) {
      return this.inflight
    }

    const request = this.fetchAndResolve(options.signal).finally(() => {
      if (this.inflight === request) {
        this.inflight = null
      }
    })
    this.inflight = request
    return request
  }

  private async fetchAndResolve(callerSignal?: AbortSignal): Promise<AcpRegistryFetchResult> {
    const timeoutSignal = AbortSignal.timeout(this.timeoutMs)
    const signal = callerSignal ? AbortSignal.any([callerSignal, timeoutSignal]) : timeoutSignal
    try {
      const response = await this.fetcher(this.registryUrl, {
        signal,
        headers: { accept: 'application/json' }
      })
      if (!response.ok) {
        await response.body?.cancel().catch(() => undefined)
        throw new Error(`ACP Registry returned HTTP ${response.status}`)
      }
      const raw: unknown = await response.json()
      const document = parseAcpRegistryDocument(raw)
      if (document.agents.length === 0) {
        throw new Error('ACP Registry returned no valid agents')
      }
      const fetchedAt = this.now()
      this.memoryCache = { document, fetchedAt }
      await this.writeDiskCache(document, fetchedAt).catch(() => undefined)
      return {
        document,
        source: 'live',
        offline: false,
        fetchedAt
      }
    } catch (error) {
      const reason = timeoutSignal.aborted
        ? 'ACP Registry request timed out. Showing offline catalog.'
        : errorMessage(error)
      return this.resolveOfflineFallback(reason)
    }
  }

  private async resolveOfflineFallback(reason: string): Promise<AcpRegistryFetchResult> {
    if (this.memoryCache) {
      return {
        document: this.memoryCache.document,
        source: 'cache',
        offline: true,
        fetchedAt: this.memoryCache.fetchedAt,
        error: reason
      }
    }
    const disk = await this.readDiskCache().catch(() => null)
    if (disk) {
      this.memoryCache = disk
      return {
        document: disk.document,
        source: 'cache',
        offline: true,
        fetchedAt: disk.fetchedAt,
        error: reason
      }
    }
    return {
      document: ACP_REGISTRY_FALLBACK_DOCUMENT,
      source: 'fallback',
      offline: true,
      fetchedAt: null,
      error: reason
    }
  }

  private async readDiskCache(): Promise<{
    document: AcpRegistryDocument
    fetchedAt: number
  } | null> {
    const filePath = this.resolveCacheFilePath()
    if (!filePath) {
      return null
    }
    const rawText = await readFile(filePath, 'utf8')
    const parsed: unknown = JSON.parse(rawText)
    if (!isDiskCacheEnvelope(parsed)) {
      return null
    }
    const document = parseAcpRegistryDocument(parsed.document)
    if (document.agents.length === 0) {
      return null
    }
    return { document, fetchedAt: parsed.fetchedAt }
  }

  private async writeDiskCache(document: AcpRegistryDocument, fetchedAt: number): Promise<void> {
    const filePath = this.resolveCacheFilePath()
    if (!filePath) {
      return
    }
    await mkdir(dirname(filePath), { recursive: true })
    const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`
    try {
      const payload: DiskCacheEnvelope = { fetchedAt, document }
      await writeFile(tmpPath, JSON.stringify(payload), 'utf8')
      await rename(tmpPath, filePath)
    } catch (error) {
      await rm(tmpPath, { force: true }).catch(() => undefined)
      throw error
    }
  }
}
