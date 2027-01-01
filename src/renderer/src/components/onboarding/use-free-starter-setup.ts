import { useCallback, useRef, useState } from 'react'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type { FreeStarterSetupResult } from '../../../../shared/onboarding/free-starter'
import { relearnHostStructuredAgents } from '@/runtime/native-chat/agent-catalogs/host-structured-agents'
import { callRuntimeRpc } from '@/runtime/rpc/calls/runtime-rpc-call'

const SETUP_TIMEOUT_MS = 180_000
const FALLBACK_ERROR =
  "Couldn't set up the free agent right now. Check your connection and try again, or install Claude Code, Codex, or another agent below."

export type FreeStarterStatus = 'idle' | 'setting_up' | 'error'

export type FreeStarterController = {
  status: FreeStarterStatus
  error: string | null
  start: () => void
}

async function runFreeStarterRequest({
  refreshAgents,
  onReady,
  onSuccess,
  onFailure,
  onComplete
}: {
  refreshAgents: () => Promise<unknown>
  onReady: (agent: TuiAgent) => void
  onSuccess: () => void
  onFailure: (message: string) => void
  onComplete: () => void
}): Promise<void> {
  try {
    const result = await callRuntimeRpc<FreeStarterSetupResult>(
      { kind: 'local' },
      'onboarding.setupFreeStarter',
      {},
      { timeoutMs: SETUP_TIMEOUT_MS, wake: true }
    )
    if (!result.ok) {
      onFailure(result.message || FALLBACK_ERROR)
      return
    }
    await Promise.all([
      refreshAgents().catch(() => undefined),
      relearnHostStructuredAgents(LOCAL_EXECUTION_HOST_ID, null, undefined).catch(() => undefined)
    ])
    onSuccess()
    onReady(result.agent)
  } catch (caught) {
    const detail = caught instanceof Error ? caught.message.trim() : ''
    onFailure(detail || FALLBACK_ERROR)
  } finally {
    onComplete()
  }
}

/** Explicit, user-clicked 1-click free starter bootstrap for Electron onboarding. */
export function useFreeStarterSetup({
  refreshAgents,
  onReady
}: {
  refreshAgents: () => Promise<unknown>
  onReady: (agent: TuiAgent) => void
}): FreeStarterController {
  const [status, setStatus] = useState<FreeStarterStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const inFlightRef = useRef(false)

  const start = useCallback(() => {
    if (inFlightRef.current) {
      return
    }
    inFlightRef.current = true
    setStatus('setting_up')
    setError(null)
    void runFreeStarterRequest({
      refreshAgents,
      onReady,
      onSuccess: () => setStatus('idle'),
      onFailure: (message) => {
        setStatus('error')
        setError(message)
      },
      onComplete: () => {
        inFlightRef.current = false
      }
    })
  }, [onReady, refreshAgents])

  return { status, error, start }
}
