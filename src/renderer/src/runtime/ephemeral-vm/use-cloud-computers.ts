import { useCallback, useEffect, useRef, useState } from 'react'
import { useMountedRef } from '@/hooks/useMountedRef'
import type { CloudComputerList } from '../../../../shared/cloud-computer/cloud-computer'

const CHANGING_POLL_MS = 4_000
const IDLE_POLL_MS = 60_000

async function fetchCloudComputers(): Promise<
  CloudComputerList | { computers: null; failure: CloudComputerList['failure'] } | null
> {
  if (!window.api.cloudComputer?.list) {
    return null
  }
  try {
    return await window.api.cloudComputer.list()
  } catch (error) {
    return {
      computers: null,
      failure: { error: error instanceof Error ? error.message : String(error) }
    }
  }
}

/** What the user's cloud providers are running for Ceruden, kept fresh while shown. */
export function useCloudComputers(): {
  list: CloudComputerList | null
  loading: boolean
  refresh: () => Promise<void>
} {
  const [list, setList] = useState<CloudComputerList | null>(null)
  const [loading, setLoading] = useState(false)
  const mountedRef = useMountedRef()
  const requestIdRef = useRef(0)
  const refresh = useCallback(async (): Promise<void> => {
    const requestId = ++requestIdRef.current
    setLoading(true)
    const next = await fetchCloudComputers()
    if (!mountedRef.current || requestId !== requestIdRef.current) {
      return
    }
    if (next) {
      setList((current) => ({
        computers: next.computers ?? current?.computers ?? [],
        failure: next.failure
      }))
    }
    setLoading(false)
  }, [mountedRef])
  useEffect(() => {
    void refresh()
    const unsubscribe = window.api.ephemeralVm?.onRuntimesChanged?.(() => void refresh())
    return () => {
      unsubscribe?.()
    }
  }, [refresh])
  useEffect(() => {
    if (!list) {
      return
    }
    const changing = list.computers.some(({ state }) =>
      ['starting', 'stopping', 'deleting'].includes(state)
    )
    const timer = setTimeout(() => void refresh(), changing ? CHANGING_POLL_MS : IDLE_POLL_MS)
    return () => clearTimeout(timer)
  }, [list, refresh])
  return { list, loading, refresh }
}
