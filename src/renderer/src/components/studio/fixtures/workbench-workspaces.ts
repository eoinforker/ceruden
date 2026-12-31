import type { Repo } from '../../../../../shared/repository/repo-types'
import type { HostHeaderRow } from '../../../../../shared/sidebar-list/hosts/host-section-rows'
import type { Bot } from '../../../../../shared/bot-types'
import { mascotAvatar, type BotMascotId } from '../../../../../shared/bot-avatar'
import type { BotAvatarOutfit } from '../../../../../shared/bots/bot-avatar-outfit'
import {
  MINUTE,
  makeWorktree,
  type WorkspaceSeed
} from '../../sidebar/worktree-card-slot-fixture-seeds'

export type VariantId =
  | 'baseline-dark'
  | 'baseline-light'
  | 'daylight'
  | 'hazel'
  | 'split'
  | 'north'

export const noop = (): void => {}
export const ime = {
  isComposing: () => false,
  ownsKeyDown: () => false,
  reset: noop,
  setComposing: noop
}

export const NOW = Date.now()
export const HOUR = 60 * MINUTE
export const DAY = 24 * HOUR

export const REPO_WEB: Repo = {
  id: 'repo-acme',
  path: '/repo/acme-web',
  displayName: 'acme-web',
  badgeColor: '#1f8a54',
  repoIcon: { type: 'lucide', name: 'Globe' },
  addedAt: 0
}

export const REPO_TOKENS: Repo = {
  id: 'repo-tokens',
  path: '/repo/design-system',
  displayName: 'design-system',
  badgeColor: '#c25b1c',
  repoIcon: { type: 'lucide', name: 'Palette' },
  addedAt: 0
}

export const REPO_RELAY: Repo = {
  id: 'repo-relay',
  path: '/repo/api-relay',
  displayName: 'api-relay',
  badgeColor: '#3b5bdb',
  repoIcon: { type: 'lucide', name: 'Braces' },
  addedAt: 0
}

export const REPOS = [REPO_WEB, REPO_TOKENS, REPO_RELAY]
export const REPO_BY_WORKTREE: Record<string, Repo> = {
  'wt-checkout': REPO_WEB,
  'wt-handoff': REPO_TOKENS,
  'wt-relay': REPO_RELAY,
  'wt-main': REPO_WEB
}

function makeDesignBot(
  id: string,
  name: string,
  mascot: BotMascotId,
  avatarColor: string,
  avatarOutfit: BotAvatarOutfit,
  sidebarOrder: number
): Bot {
  return {
    id,
    name,
    hostId: 'local',
    folder: id,
    folderWorkspaceId: `fw-${id}`,
    agent: 'claude',
    avatar: mascotAvatar(mascot),
    avatarColor,
    avatarOutfit,
    paused: false,
    notifications: { needsPermission: true, taskComplete: true, couldNotFinish: true },
    members: [],
    slack: null,
    linear: null,
    github: null,
    chatSessionId: `chat-${id}`,
    sidebarOrder,
    createdAt: 1,
    updatedAt: 1
  }
}

export const DESIGN_BOTS: Bot[] = [
  makeDesignBot('critic', 'Design Critic', 'A1', '#c5dfb5', 'artist', 0),
  makeDesignBot('tokens', 'Token Auditor', 'E1', '#f8cfa8', 'scientist', 1),
  makeDesignBot('a11y', 'A11y Guard', 'K2', '#b5e3d8', 'reviewer', 2)
]

export const WORKSPACES: WorkspaceSeed[] = [
  {
    id: 'wt-checkout',
    name: 'eu-promo-checkout',
    agents: [
      {
        agentType: 'claude',
        state: 'working',
        minutesAgo: 1,
        toolName: 'Edit',
        toolInput: 'CheckoutCard.tsx'
      },
      {
        agentType: 'codex',
        state: 'done',
        minutesAgo: 4,
        unread: true,
        message: 'VAT rules updated · 11/11 tests pass'
      },
      {
        agentType: 'gemini',
        state: 'done',
        minutesAgo: 6,
        message: 'Verified EU10 & EU20 regressions'
      }
    ]
  },
  {
    id: 'wt-handoff',
    name: 'design-token-polish',
    agents: [
      {
        agentType: 'codex',
        state: 'blocked',
        minutesAgo: 3,
        prompt: 'Approve contrast update on checkout CTA'
      }
    ]
  },
  {
    id: 'wt-relay',
    name: 'relay-reconnect-backoff',
    agents: [
      {
        agentType: 'claude',
        state: 'done',
        minutesAgo: 18,
        message: 'Exponential backoff verified on drop'
      }
    ]
  },
  {
    id: 'wt-main',
    name: 'main',
    agents: [],
    lastActivityMinutesAgo: 240
  }
]

export const HOST_LOCAL: HostHeaderRow = {
  type: 'host-header',
  key: 'host:local',
  hostId: 'local',
  kind: 'local',
  label: 'Local Mac',
  detail: 'm4-studio.local',
  health: 'available',
  collapsed: false,
  count: 4
}

export const worktreeList = WORKSPACES.map((seed) => ({
  ...makeWorktree(seed, NOW),
  repoId: (REPO_BY_WORKTREE[seed.id] ?? REPO_WEB).id
}))
