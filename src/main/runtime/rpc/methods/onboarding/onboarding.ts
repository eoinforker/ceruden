import { OnboardingSetupFreeStarterParams } from '../../../../../shared/rpc-contract/onboarding/onboarding-params'
import { FREE_STARTER_AGENT } from '../../../../../shared/onboarding/free-starter'
import { setupFreeStarter, waitForManagedCliInstall } from '../../../../onboarding/free-starter'
import {
  HOST_DEFAULT_AGENT_DETECTION,
  refreshAgentsOnHost
} from '../../../../preflight/workspace-agent-detection'
import { defineMethod } from '../../core'
import { selectedInstallation } from '../host-management/managed-runtime-install'
import { hostDetectionOptions } from '../preflight/preflight'

export const ONBOARDING_METHODS = [
  defineMethod({
    name: 'onboarding.setupFreeStarter',
    permission: 'host-admin',
    share: 'not-shared',
    params: OnboardingSetupFreeStarterParams,
    handler: async (params, { runtime, signal }) => {
      const installation = selectedInstallation(FREE_STARTER_AGENT, runtime, 'cli')
      return setupFreeStarter(
        {
          getInstallationStatus: () => installation.status(true),
          installAndWait: (abortSignal) => waitForManagedCliInstall(installation, abortSignal),
          refreshAgents: async () => {
            const refreshed = await refreshAgentsOnHost(
              HOST_DEFAULT_AGENT_DETECTION,
              hostDetectionOptions(runtime),
              true
            )
            return refreshed.agents
          },
          setDefaultAgentIfUnset: (agent) => {
            const store = runtime.requireStore()
            if (store.getSettings().defaultTuiAgent == null) {
              store.updateSettings?.({ defaultTuiAgent: agent })
            }
          }
        },
        { model: params.model, signal }
      )
    }
  })
] as const
