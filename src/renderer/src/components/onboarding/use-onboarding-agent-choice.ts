import { useCallback, useEffect, useMemo, useState } from 'react'
import { getAgentCatalog } from '@/lib/agent-catalog/agent-catalog'
import { useAppStoreFields, useAppStoreKey } from '@/store/use-app-store-keys'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { isBotAgent } from '../../../../shared/bot-types'
import type { OnboardingHelper } from './onboarding-first-tasks'
import { useChatAgentDetection } from './use-chat-agent-detection'
import { useFreeStarterSetup } from './use-free-starter-setup'

/** The agents found here that can run `helper`, and the one it will run on. */
export function useOnboardingAgentChoice(helper: OnboardingHelper) {
  const savedAgent = useAppStoreKey('settings', (settings) => settings?.defaultTuiAgent)
  // A custom command runs an agent that detection never finds on PATH.
  const commands = useAppStoreKey('settings', (settings) => settings?.agentCmdOverrides)
  const detected = useAppStoreKey('detectedAgentIds')
  const checking = useAppStoreFields(
    ['isDetectingAgents', 'isRefreshingAgents'],
    (state) => state.isDetectingAgents || state.isRefreshingAgents
  )
  const { chatDetected, refreshDetectedAgents } = useChatAgentDetection()
  const [chosen, setChosen] = useState<TuiAgent | null>(null)

  const refreshAllAgents = useCallback(
    () => refreshDetectedAgents(undefined, { wakeWslDistro: true }),
    [refreshDetectedAgents]
  )

  useEffect(() => {
    // First-run setup is a user act: it may start the default WSL distro to find its agents.
    void refreshAllAgents()
  }, [refreshAllAgents])

  const freeStarter = useFreeStarterSetup({
    refreshAgents: refreshAllAgents,
    onReady: setChosen
  })

  const agents = useMemo((): TuiAgent[] => {
    if (helper === 'terminal') {
      return getAgentCatalog()
        .map((entry) => entry.id)
        .filter((id) => detected?.includes(id) || commands?.[id])
    }
    const chats = chatDetected ?? []
    return helper === 'chat' ? chats : chats.filter(isBotAgent)
  }, [chatDetected, commands, detected, helper])

  const agent =
    [chosen, savedAgent].find((id): id is TuiAgent => agents.some((entry) => entry === id)) ??
    agents[0] ??
    null
  return {
    agent,
    agents,
    checking: agents.length === 0 && (checking || chatDetected === null),
    setAgent: setChosen,
    checkAgain: () => void refreshAllAgents(),
    freeStarter
  }
}
