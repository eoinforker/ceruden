// Pinned, bounded client for the Official MCP Registry (`registry.modelcontextprotocol.io`).
import type {
  McpRegistrySearchParams,
  McpRegistrySearchResult,
  McpRegistryServer
} from '../../shared/mcp-servers/mcp-registry-types'
import { throwIfSignalAborted } from '../../shared/concurrency/abort-signal-reason'
import { readFetchResponseJsonWithinLimit } from '../../shared/network/fetch-response-body'
import { getMainHttpClient } from '../network/http-client'
import {
  asNonEmptyString,
  asRecord,
  deriveRegistryTrustTier,
  normalizeRegistryPackage,
  normalizeRegistryServerEntry
} from './mcp-registry-normalize'

export { deriveRegistryTrustTier, normalizeRegistryPackage, normalizeRegistryServerEntry }

export const OFFICIAL_MCP_REGISTRY_URL = 'https://registry.modelcontextprotocol.io/v0.1/servers'
const REGISTRY_TIMEOUT_MS = 10_000
const REGISTRY_MAX_BYTES = 1024 * 1024
const REGISTRY_CACHE_TTL_MS = 60_000
const REGISTRY_CACHE_MAX_ENTRIES = 50
const DEFAULT_LIMIT = 24
const MAX_LIMIT = 50
const MAX_SEARCH_LENGTH = 200
const MAX_CURSOR_LENGTH = 512

type CacheEntry = { storedAt: number; value: McpRegistrySearchResult }
const searchCache = new Map<string, CacheEntry>()

export function clearMcpRegistryCache(): void {
  searchCache.clear()
}

function readCache(key: string): McpRegistrySearchResult | null {
  const hit = searchCache.get(key)
  if (!hit) {
    return null
  }
  if (Date.now() - hit.storedAt >= REGISTRY_CACHE_TTL_MS) {
    searchCache.delete(key)
    return null
  }
  // Refresh insertion order for LRU eviction.
  searchCache.delete(key)
  searchCache.set(key, hit)
  return hit.value
}

function writeCache(key: string, value: McpRegistrySearchResult): void {
  searchCache.delete(key)
  if (searchCache.size >= REGISTRY_CACHE_MAX_ENTRIES) {
    const oldest = searchCache.keys().next().value
    if (oldest !== undefined) {
      searchCache.delete(oldest)
    }
  }
  searchCache.set(key, { storedAt: Date.now(), value })
}

export async function searchOfficialMcpRegistry(
  params: McpRegistrySearchParams = {},
  callerSignal?: AbortSignal
): Promise<McpRegistrySearchResult> {
  throwIfSignalAborted(callerSignal)
  const search = params.search?.trim().slice(0, MAX_SEARCH_LENGTH) ?? ''
  const cursor = params.cursor?.trim().slice(0, MAX_CURSOR_LENGTH) ?? ''
  const requested = params.limit ?? DEFAULT_LIMIT
  const limit = Number.isInteger(requested)
    ? Math.min(MAX_LIMIT, Math.max(1, requested))
    : DEFAULT_LIMIT
  const cacheKey = JSON.stringify([search, limit, cursor])
  const cached = readCache(cacheKey)
  if (cached) {
    return cached
  }
  const url = new URL(OFFICIAL_MCP_REGISTRY_URL)
  url.searchParams.set('version', 'latest')
  url.searchParams.set('limit', String(limit))
  if (search) {
    url.searchParams.set('search', search)
  }
  if (cursor) {
    url.searchParams.set('cursor', cursor)
  }
  const timeout = AbortSignal.timeout(REGISTRY_TIMEOUT_MS)
  const signal = callerSignal ? AbortSignal.any([callerSignal, timeout]) : timeout
  const response = await getMainHttpClient().fetch(url.href, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    redirect: 'error',
    signal
  })
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined)
    throw new Error(`MCP Registry request failed with status ${response.status}`)
  }
  let rawPayload: unknown
  try {
    rawPayload = await readFetchResponseJsonWithinLimit<unknown>(response, REGISTRY_MAX_BYTES)
  } catch (error) {
    if (!response.bodyUsed) {
      await response.body?.cancel().catch(() => undefined)
    }
    throw error
  }
  const payload = asRecord(rawPayload)
  const rawServers = Array.isArray(payload?.servers) ? payload.servers : []
  const servers: McpRegistryServer[] = []
  const seenNames = new Set<string>()
  for (const item of rawServers) {
    const normalized = normalizeRegistryServerEntry(item)
    if (normalized && !seenNames.has(normalized.name)) {
      seenNames.add(normalized.name)
      servers.push(normalized)
    }
  }
  const rawNextCursor = asNonEmptyString(asRecord(payload?.metadata)?.nextCursor)
  const nextCursor =
    rawNextCursor && rawNextCursor.length <= MAX_CURSOR_LENGTH ? rawNextCursor : undefined
  const result: McpRegistrySearchResult = {
    servers,
    ...(nextCursor ? { nextCursor } : {})
  }
  writeCache(cacheKey, result)
  return result
}
