import type { GlobalSettings } from './global-settings-types'

export const DEFAULT_EXPERIMENTAL_SETTINGS = {
  // Why: off keeps the cosmetic overlay unmounted for users who never opt in.
  experimentalPet: false,
  experimentalActivity: false,
  experimentalActivityDefaultedOffForAllUsers: true,
  experimentalAgentHibernation: true,
  experimentalAgentHibernationDefaultedOn: true,
  experimentalSharedCodexServers: false,
  agentHibernationIdleMs: 30 * 60 * 1000,
  experimentalNewWorktreeCardStyle: true,
  experimentalWorktreeCardV2: true,
  // Off: pages sit at the sidebar's foot and Threads is a tab; Settings can bring the rail and its inbox back.
  experimentalAppRail: false,
  experimentalActivityCenter: false,
  experimentalEphemeralVms: false,
  experimentalBunAotRuntime: false,
  experimentalWslHosts: true,
  // Fresh profiles start past both one-shot WSL rollouts, so nothing in them reads as pre-rollout.
  experimentalWslHostsDefaultedOn: true,
  wslDriveLegacyGitRepoIds: [],
  experimentalOrchestrationPanel: false,
  experimentalSlackQuestionCards: false
} satisfies Partial<GlobalSettings>
