import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useMountedRef } from '@/hooks/useMountedRef'
import type { CloudComputerStatus } from '../../../../shared/cloud-computer/cloud-computer'

/** Null until read, and where this client can't manage cloud computers (the web app). */
export function useCloudComputerStatus(enabled = true): {
  status: CloudComputerStatus | null
  setStatus: (status: CloudComputerStatus) => void
  refresh: () => Promise<void>
} {
  const [status, setStatus] = useState<CloudComputerStatus | null>(null)
  const mountedRef = useMountedRef()
  const refresh = useCallback(async (): Promise<void> => {
    try {
      const next = await window.api.cloudComputer?.status()
      if (next && mountedRef.current) {
        setStatus(next)
      }
    } catch {
      // Unread status just leaves the option out; creating one still reports its own errors.
    }
  }, [mountedRef])
  useEffect(() => {
    if (!enabled) {
      return
    }
    void refresh()
    const unsubscribe = window.api.cloudComputer?.onStatusChanged?.((result) => {
      if (result.ok) {
        void refresh()
      } else {
        toast.error(result.error)
      }
    })
    return () => {
      unsubscribe?.()
    }
  }, [enabled, refresh])
  return { status, setStatus, refresh }
}
