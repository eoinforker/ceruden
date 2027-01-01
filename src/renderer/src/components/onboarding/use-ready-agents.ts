import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { getAgentCatalog } from '@/lib/agent-catalog/agent-catalog'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { useChatAgentDetection } from './use-chat-agent-detection'

/** Detects every ready coding agent on this machine (chat-ready, CLI on PATH, or custom override). */
export function useReadyAgents({
  wakeWslDistro = false,
  autoRefresh = true
}: {
  wakeWslDistro?: boolean
  autoRefresh?: boolean
} = {}) {
  const savedAgent = useAppStoreKey('settings', (settings) => settings?.defaultTuiAgent ?? null)
  const commands = useAppStoreKey('settings', (settings) => settings?.agentCmdOverrides)
  const detected = useAppStoreKey('detectedAgentIds')
  const checking = useAppStoreFields(
    ['isDetectingAgents', 'isRefreshingAgents'],
    (state) => state.isDetectingAgents || state.isRefreshingAgents
  )
  const { chatDetected, refreshDetectedAgents } = useChatAgentDetection()
  const [chosen, setChosen] = useState<TuiAgent | null>(null)
  const triggeredRefreshRef = useRef(false)

  const refreshAllAgents = useCallback(
    () => refreshDetectedAgents(undefined, { wakeWslDistro }),
    [refreshDetectedAgents, wakeWslDistro]
  )

  useEffect(() => {
    if (!autoRefresh || triggeredRefreshRef.current) {
      return
    }
    if (wakeWslDistro || detected === null || chatDetected === null) {
      triggeredRefreshRef.current = true
      void refreshAllAgents()
    }
  }, [autoRefresh, chatDetected, detected, refreshAllAgents, wakeWslDistro])

  const readyAgents = useMemo((): TuiAgent[] => {
    const seen = new Set<TuiAgent>()
    const result: TuiAgent[] = []
    const add = (id: TuiAgent): void => {
      if (!seen.has(id)) {
        seen.add(id)
        result.push(id)
      }
    }
    for (const id of chatDetected ?? []) {
      add(id)
    }
    for (const entry of getAgentCatalog()) {
      if (detected?.includes(entry.id) || commands?.[entry.id]) {
        add(entry.id)
      }
    }
    return result
  }, [chatDetected, commands, detected])

  const agent =
    [chosen, savedAgent].find((id): id is TuiAgent => readyAgents.some((entry) => entry === id)) ??
    readyAgents[0] ??
    null

  const detecting =
    readyAgents.length === 0 && (checking || detected === null || chatDetected === null)

  return {
    agent,
    readyAgents,
    detecting,
    setAgent: setChosen,
    refreshAllAgents
  }
}
