// Debounced, abortable Official MCP Registry search hook with cursor pagination.
import { useCallback, useEffect, useRef, useState } from 'react'
import type { McpRegistryServer } from '../../../../../shared/mcp-servers/mcp-registry-types'
import type { RuntimeClientTarget } from '../../../../../shared/remote-runtime/host-catalog/runtime-client-target'
import { searchMcpRegistry } from '@/runtime/mcp-servers/mcp-servers-client'
import { getRuntimeTargetHostId } from '@/runtime/rpc/targets/runtime-client-target'

const SEARCH_DEBOUNCE_MS = 300
const PAGE_LIMIT = 24

export type McpRegistryState = {
  servers: readonly McpRegistryServer[]
  nextCursor?: string
  loading: boolean
  loadingMore: boolean
  unsupported: boolean
  error: string | null
  loadMoreError: string | null
  onLoadMore?: () => void
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

export function mergeRegistryServers(
  existing: readonly McpRegistryServer[],
  incoming: readonly McpRegistryServer[]
): McpRegistryServer[] {
  const seen = new Set(existing.map((server) => server.name))
  const next = [...existing]
  for (const server of incoming) {
    if (!seen.has(server.name)) {
      seen.add(server.name)
      next.push(server)
    }
  }
  return next
}

export function useMcpRegistrySearch(
  target: RuntimeClientTarget,
  enabled: boolean,
  query: string
): McpRegistryState {
  const trimmed = query.trim()
  const targetKey = getRuntimeTargetHostId(target)
  const [servers, setServers] = useState<McpRegistryServer[]>([])
  const [nextCursor, setNextCursor] = useState<string | undefined>(undefined)
  const [loading, setLoading] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [unsupported, setUnsupported] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [loadMoreError, setLoadMoreError] = useState<string | null>(null)
  const requestIdRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)
  const lastTargetKeyRef = useRef(targetKey)

  useEffect(() => {
    abortRef.current?.abort()
    abortRef.current = null
    // Bump requestId even when turning disabled so a late resolve/reject cannot write stale rows.
    const id = ++requestIdRef.current
    if (lastTargetKeyRef.current !== targetKey) {
      lastTargetKeyRef.current = targetKey
      setUnsupported(false)
    }
    if (!enabled) {
      setServers([])
      setNextCursor(undefined)
      setError(null)
      setLoadMoreError(null)
      setLoading(false)
      setLoadingMore(false)
      return
    }
    const controller = new AbortController()
    abortRef.current = controller
    setLoading(true)
    setLoadingMore(false)
    setError(null)
    setLoadMoreError(null)
    const timer = window.setTimeout(() => {
      void searchMcpRegistry(
        target,
        { ...(trimmed ? { search: trimmed } : {}), limit: PAGE_LIMIT },
        { signal: controller.signal }
      )
        .then((result) => {
          if (requestIdRef.current !== id) {
            return
          }
          if (result.unsupported) {
            setUnsupported(true)
            setServers([])
            setNextCursor(undefined)
            return
          }
          setUnsupported(false)
          setServers(mergeRegistryServers([], result.servers))
          setNextCursor(result.nextCursor)
        })
        .catch((caught: unknown) => {
          if (requestIdRef.current !== id || isAbortError(caught)) {
            return
          }
          setError(caught instanceof Error ? caught.message : String(caught))
        })
        .finally(() => {
          if (requestIdRef.current === id) {
            setLoading(false)
          }
        })
    }, SEARCH_DEBOUNCE_MS)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [target, targetKey, enabled, trimmed])

  const loadMore = useCallback(() => {
    if (!enabled || !nextCursor || loading || loadingMore) {
      return
    }
    const id = requestIdRef.current
    const controller = new AbortController()
    abortRef.current?.abort()
    abortRef.current = controller
    setLoadingMore(true)
    setLoadMoreError(null)
    void searchMcpRegistry(
      target,
      { ...(trimmed ? { search: trimmed } : {}), limit: PAGE_LIMIT, cursor: nextCursor },
      { signal: controller.signal }
    )
      .then((result) => {
        if (requestIdRef.current !== id) {
          return
        }
        if (result.unsupported) {
          setUnsupported(true)
          setServers([])
          setNextCursor(undefined)
          return
        }
        setServers((current) => mergeRegistryServers(current, result.servers))
        setNextCursor(result.nextCursor)
      })
      .catch((caught: unknown) => {
        if (requestIdRef.current !== id || isAbortError(caught)) {
          return
        }
        setLoadMoreError(caught instanceof Error ? caught.message : String(caught))
      })
      .finally(() => {
        if (requestIdRef.current === id) {
          setLoadingMore(false)
        }
      })
  }, [target, enabled, nextCursor, loading, loadingMore, trimmed])

  return {
    servers,
    nextCursor,
    loading,
    loadingMore,
    unsupported,
    error,
    loadMoreError,
    onLoadMore: nextCursor ? loadMore : undefined
  }
}
