import type { useTranslate } from '@/i18n/use-translate'

export type OnboardingSetupAgentId =
  | 'claude'
  | 'codex'
  | 'antigravity'
  | 'gemini'
  | 'grok'
  | 'opencode'

export type OnboardingAgentEntry = {
  id: OnboardingSetupAgentId
  docsUrl: string
  supportsManagedRuntime: boolean
}

export const ONBOARDING_SETUP_AGENTS: readonly OnboardingAgentEntry[] = [
  {
    id: 'claude',
    docsUrl: 'https://code.claude.com/docs/en/setup',
    supportsManagedRuntime: true
  },
  {
    id: 'codex',
    docsUrl: 'https://developers.openai.com/codex/cli',
    supportsManagedRuntime: true
  },
  {
    id: 'antigravity',
    docsUrl: 'https://antigravity.google/docs/getting-started?tab=cli',
    supportsManagedRuntime: false
  },
  {
    id: 'gemini',
    docsUrl: 'https://github.com/google-gemini/gemini-cli',
    supportsManagedRuntime: false
  },
  {
    id: 'grok',
    docsUrl: 'https://x.ai/cli',
    supportsManagedRuntime: true
  },
  {
    id: 'opencode',
    docsUrl: 'https://opencode.ai/docs/cli/',
    supportsManagedRuntime: true
  }
]

export function setupAgentLabel(
  id: OnboardingSetupAgentId,
  t: ReturnType<typeof useTranslate>
): string {
  switch (id) {
    case 'claude':
      return t('components.onboarding.helper.agentName.claude', 'Claude Code')
    case 'codex':
      return t('components.onboarding.helper.agentName.codex', 'Codex')
    case 'antigravity':
      return t('components.onboarding.helper.agentName.antigravity', 'Antigravity')
    case 'gemini':
      return t('components.onboarding.helper.agentName.gemini', 'Gemini')
    case 'grok':
      return t('components.onboarding.helper.agentName.grok', 'Grok')
    case 'opencode':
      return t('components.onboarding.helper.agentName.opencode', 'OpenCode')
  }
}
