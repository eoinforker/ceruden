import type { TerminalTab } from '../../../../../shared/workspace-layout/terminal-tab-types'
import type { NativeChatMessage } from '../../../../../shared/native-chat/native-chat-types'
import type {
  SessionOptionDescriptor,
  SessionOptionsSurface
} from '../../../../../shared/native-chat/input/native-chat-session-options'
import type { ProviderRateLimits } from '../../../../../shared/agent-usage/rate-limits/rate-limit-types'
import { orchestrationMailFixture } from '../../../../../shared/agent-session/orchestration-mail.test-fixture'
import type { NativeChatLiveSession } from '../../native-chat/session/terminal/read/native-chat-live-session-contract'
import { DAY, HOUR, noop, NOW, type VariantId } from './workbench-workspaces'
import { MINUTE } from '../../sidebar/worktree-card-slot-fixture-seeds'

export const MESSAGES: NativeChatMessage[] = [
  {
    id: 'm-user-1',
    role: 'user',
    source: 'transcript',
    timestamp: NOW - 9 * MINUTE,
    blocks: [
      {
        type: 'text',
        text: 'Fix ACME-412 for EU promo codes and refine the checkout CTA with the pinned note.'
      }
    ]
  },
  {
    id: 'm-asst-1',
    role: 'assistant',
    source: 'transcript',
    timestamp: NOW - 8 * MINUTE,
    blocks: [
      {
        type: 'text',
        text: 'Started **tax-rules** on Codex and **promo-tests** on Gemini in parallel. While they run, I am updating `CheckoutCard.tsx`.'
      }
    ]
  },
  {
    id: 'm-edit-1',
    role: 'assistant',
    source: 'transcript',
    timestamp: NOW - 5 * MINUTE,
    blocks: [
      {
        type: 'tool-call',
        name: 'Edit',
        state: 'completed',
        input: {
          file_path: '/repo/acme-web/src/components/CheckoutCard.tsx',
          old_string: 'className="w-full rounded-md bg-black py-2.5 text-white"',
          new_string:
            'className="w-full rounded-lg bg-primary py-2.5 text-primary-foreground shadow-xs"'
        }
      },
      { type: 'tool-result', output: 'Updated src/components/CheckoutCard.tsx (+1 -1).' }
    ]
  },
  {
    ...orchestrationMailFixture({
      body: 'Fixed. Promo discounts now apply after VAT for EU regions, and all 11 tax tests pass.'
    }),
    id: 'm-mail-tax',
    timestamp: NOW - 3 * MINUTE
  },
  {
    id: 'm-asst-2',
    role: 'assistant',
    source: 'transcript',
    timestamp: NOW - 2 * MINUTE,
    blocks: [
      {
        type: 'text',
        text: 'Both workers are done (11 tax + 8 regression tests green) and the live preview refreshed. Want me to apply note #1 and open the PR?'
      }
    ]
  }
]

export const SESSION: NativeChatLiveSession = {
  messages: MESSAGES,
  agent: 'claude',
  sessionId: 'ceruden-preview-session',
  status: 'ready',
  readPhase: 'ready',
  hasMore: false,
  loadingEarlier: false,
  olderHistoryGeneration: 0,
  loadEarlier: async () => 'applied'
}

export const SESSION_OPTIONS: SessionOptionDescriptor[] = [
  {
    id: 'permissionMode',
    label: 'Permissions',
    category: 'mode',
    transport: 'agent-session',
    valueSource: 'applied',
    settable: true,
    kind: {
      type: 'select',
      currentValue: 'auto',
      settingsAgent: 'claude',
      choices: [
        { value: 'ask', label: 'Ask for approval' },
        { value: 'auto', label: 'Approve for me' },
        { value: 'full-access', label: 'Full access' }
      ]
    }
  },
  {
    id: 'model',
    label: 'Model',
    category: 'model',
    transport: 'agent-session',
    valueSource: 'applied',
    settable: true,
    kind: {
      type: 'select',
      currentValue: 'opus',
      choices: [
        { value: 'opus', label: 'Opus 5.5' },
        { value: 'omp', label: 'omp · Claude' }
      ]
    }
  }
]

export const SESSION_SURFACE: SessionOptionsSurface = {
  getSnapshot: () => SESSION_OPTIONS,
  subscribe: () => noop,
  setOption: async () => ({ snapshot: SESSION_OPTIONS }),
  invokeAction: async () => ({ snapshot: SESSION_OPTIONS })
}

export const CHAT_TABS: TerminalTab[] = [
  {
    id: 'tab-main',
    worktreeId: 'wt-checkout',
    ptyId: null,
    title: 'Fix ACME-412: EU promo codes',
    customTitle: null,
    color: null,
    sortOrder: 0,
    createdAt: 0,
    launchAgent: 'claude'
  },
  {
    id: 'tab-tax',
    worktreeId: 'wt-checkout',
    ptyId: null,
    title: 'tax-rules',
    customTitle: null,
    color: null,
    sortOrder: 1,
    createdAt: 0,
    launchAgent: 'codex'
  }
]

export const USAGE_PROVIDERS: ProviderRateLimits[] = [
  {
    provider: 'claude',
    session: {
      usedPercent: 42,
      windowMinutes: 300,
      resetsAt: NOW + 3 * HOUR,
      resetDescription: null
    },
    weekly: {
      usedPercent: 59,
      windowMinutes: 10_080,
      resetsAt: NOW + 4 * DAY,
      resetDescription: null
    },
    updatedAt: NOW - 10_000,
    error: null,
    status: 'ok'
  },
  {
    provider: 'codex',
    session: {
      usedPercent: 28,
      windowMinutes: 300,
      resetsAt: NOW + 2 * HOUR,
      resetDescription: null
    },
    weekly: {
      usedPercent: 44,
      windowMinutes: 10_080,
      resetsAt: NOW + 6 * DAY,
      resetDescription: null
    },
    updatedAt: NOW - 10_000,
    error: null,
    status: 'ok'
  },
  {
    provider: 'grok',
    session: null,
    weekly: {
      usedPercent: 24,
      windowMinutes: 10_080,
      resetsAt: NOW + 3 * DAY,
      resetDescription: null
    },
    updatedAt: NOW - 10_000,
    error: null,
    status: 'ok'
  }
]

export const VARIANT_META: Record<
  VariantId,
  { badge: string; title: string; subtitle: string; themed: boolean; isLightStage: boolean }
> = {
  'baseline-dark': {
    badge: 'BEFORE · UPSTREAM',
    title: 'eoinforker/ceruden (Dark)',
    subtitle: 'Untouched Ceruden components & main.css tokens at commit 9a6aaddd',
    themed: false,
    isLightStage: false
  },
  'baseline-light': {
    badge: 'BEFORE · UPSTREAM',
    title: 'eoinforker/ceruden (Light)',
    subtitle: 'Untouched Ceruden components & main.css tokens at commit 9a6aaddd',
    themed: false,
    isLightStage: true
  },
  daylight: {
    badge: 'MIX 1 · LIGHT (A + B)',
    title: 'Ceruden Daylight',
    subtitle:
      'Same Ceruden DOM · Warm alabaster-stone frame + Pond oklch shadows + Ceruden Cerulean #0a6496 accent',
    themed: true,
    isLightStage: true
  },
  hazel: {
    badge: 'MIX 2 · DARK (B + A)',
    title: 'Ceruden Hazel',
    subtitle:
      'Same Ceruden DOM · Hazel walnut glass + fading parchment hairline + #0C3554/#7CD0FF Cerulean active accents',
    themed: true,
    isLightStage: false
  },
  split: {
    badge: 'MIX 3 · HYBRID (B FRAME + A SHEET)',
    title: 'Ceruden Split Atelier',
    subtitle:
      'Same Ceruden DOM · Walnut sidebar & rail framing a native .nc-l Daylight floating workspace sheet',
    themed: true,
    isLightStage: false
  },
  north: {
    badge: 'BONUS · DARK (NORTH)',
    title: 'Ceruden North',
    subtitle:
      'Same Ceruden DOM · North.qml arctic slate-teal glass + fading ice hairline (bundled preset)',
    themed: true,
    isLightStage: false
  }
}
