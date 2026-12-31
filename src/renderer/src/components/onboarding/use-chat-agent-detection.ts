import { useCallback, useEffect } from 'react'
import { LOCAL_EXECUTION_HOST_ID } from '../../../../shared/execution-host/execution-host'
import {
  chatProviderAgents,
  useHostStructuredAgentsVersion
} from '@/runtime/native-chat/agent-catalogs/chat-provider-agents'
import { recomputeOn } from '@/lib/recompute-on'
import {
  agentLaunchRouteStoreFor,
  type ProspectiveWorkspace
} from '@/lib/agent-session/launch/routing/agent-launch-route-input'
import { useAppStoreWithHostStatuses } from '@/store/slices/runtime-status/views/use-runtime-status-view'
import {
  readChatProgram,
  resolveChatProgramContext
} from '@/lib/agent-session/launch/inventory/host-chat-program'
import { useChatProgramFacts } from '@/lib/agent-session/launch/inventory/host-chat-program-acquisition'
import { relearnHostStructuredAgents } from '@/runtime/native-chat/agent-catalogs/host-structured-agents'
import { useAppStore } from '@/store'
import { readNativeDetectedAgents } from '@/store/slices/agent-inventory/local-detected-agent-store-state'
import { appStoreActions } from '@/store/actions'

// Chat runs on this computer's own host, whatever runtime its workspaces use.
const CHAT_HOST: ProspectiveWorkspace = { kind: 'floating' }

/** Which agents can open as a chat on this computer, and which of those it can run now. */
export function useChatAgentDetection() {
  const refreshNativeDetectedAgents = appStoreActions.refreshNativeDetectedAgents
  const refreshLocalAgents = appStoreActions.refreshDetectedAgents
  const nativeDetected = useAppStore(readNativeDetectedAgents)
  const hostAgentsVersion = useHostStructuredAgentsVersion()
  useChatProgramFacts(CHAT_HOST)
  useEffect(() => {
    // Chat UI may still be off, so the background sync has not asked the local host yet.
    void relearnHostStructuredAgents(LOCAL_EXECUTION_HOST_ID, null, undefined)
  }, [])
  const refreshDetectedAgents = useCallback(
    (...args: Parameters<typeof refreshLocalAgents>) => {
      const refresh = refreshLocalAgents(...args)
      // Joins the refresh on native hosts; under WSL it re-reads the separate native inventory.
      void refreshNativeDetectedAgents()
      return refresh
    },
    [refreshLocalAgents, refreshNativeDetectedAgents]
  )
  // Claude and Codex, then the agents this computer's host registered for chat.
  const chatAgents = recomputeOn([hostAgentsVersion], () =>
    chatProviderAgents(LOCAL_EXECUTION_HOST_ID, undefined)
  )
  // Custom commands and downloaded runtimes can run Chat without a CLI on PATH.
  const chatReady = useAppStoreWithHostStatuses((appState, statuses) => {
    const state = agentLaunchRouteStoreFor(appState, statuses)
    const context = resolveChatProgramContext(state, CHAT_HOST)
    return chatAgents
      .filter((agent) => readChatProgram(statuses, agent, context, nativeDetected) === 'available')
      .join(',')
  })
  // Chat never runs in WSL, so only native installs count; null while detection is pending.
  const chatDetected =
    nativeDetected === null
      ? null
      : chatAgents.filter(
          (agent) => nativeDetected.includes(agent) || chatReady.split(',').includes(agent)
        )
  return { chatAgents, chatDetected, refreshDetectedAgents }
}
