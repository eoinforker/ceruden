import { Check, ChevronDown, MessageSquare, SquareTerminal } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { BotTemplateMascot } from '@/components/bots/templates/BotTemplateMascot'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { RadioGroup } from '@/components/ui/radio-group'
import { useTranslate } from '@/i18n/use-translate'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { botTemplateWord } from '../../../../shared/bots/bot-template-text'
import {
  ONBOARDING_BOT_IDS,
  onboardingBotLine,
  onboardingBotTemplate,
  type OnboardingHelper
} from './onboarding-first-tasks'
import { OnboardingOptionList, OnboardingOptionRadio } from './OnboardingOptionRow'
import type { FreeStarterController } from './use-free-starter-setup'

const INSTALL_GUIDE_URL = 'https://code.claude.com/docs/en/setup'
const INSTALL_CODEX_URL = 'https://developers.openai.com/codex/cli'
const INSTALL_GEMINI_URL = 'https://github.com/google-gemini/gemini-cli'

type AgentChoice = {
  agent: TuiAgent | null
  agents: readonly TuiAgent[]
  checking: boolean
  setAgent: (agent: TuiAgent) => void
  checkAgain: () => void
  freeStarter?: FreeStarterController
}

export function OnboardingHelperStep({
  helper,
  botsEnabled,
  choice,
  asksFirst,
  onHelperChange
}: {
  helper: OnboardingHelper
  botsEnabled: boolean
  choice: AgentChoice
  /** Chats still ask before commands and edits, so the page can say so. */
  asksFirst: boolean
  onHelperChange: (helper: OnboardingHelper) => void
}): React.JSX.Element {
  const t = useTranslate()
  const bots = botsEnabled ? ONBOARDING_BOT_IDS : []
  const helpers: readonly OnboardingHelper[] = [...bots, 'chat', 'terminal']
  return (
    <div className="space-y-4">
      <RadioGroup
        value={helper}
        onValueChange={(value) => {
          const picked = helpers.find((id) => id === value)
          if (picked) {
            onHelperChange(picked)
          }
        }}
        aria-label={t('components.onboarding.helper.label', 'Your first helper')}
      >
        {bots.length > 0 ? (
          <OnboardingOptionList>
            {bots.map((id) => {
              const template = onboardingBotTemplate(id)
              return template ? (
                <OnboardingOptionRadio
                  key={id}
                  value={id}
                  picture={
                    <BotTemplateMascot
                      template={template}
                      className="size-10 shrink-0 rounded-xl"
                    />
                  }
                  title={botTemplateWord(template, 'name', t)}
                  detail={onboardingBotLine(id)}
                  trailing={helper === id ? <Check className="size-4 shrink-0" /> : null}
                />
              ) : null
            })}
          </OnboardingOptionList>
        ) : null}
        <OnboardingOptionList>
          {(['chat', 'terminal'] as const).map((id) => (
            <OnboardingOptionRadio
              key={id}
              value={id}
              picture={
                <span className="grid w-10 shrink-0 place-items-center text-muted-foreground [&_svg]:size-4">
                  {id === 'chat' ? <MessageSquare /> : <SquareTerminal />}
                </span>
              }
              title={
                id === 'chat'
                  ? t('components.onboarding.helper.chat', 'Just an agent, in a chat')
                  : t('components.onboarding.helper.terminal', 'Just an agent, in a terminal')
              }
              trailing={helper === id ? <Check className="size-4 shrink-0" /> : null}
            />
          ))}
        </OnboardingOptionList>
      </RadioGroup>
      <OnboardingRunsOn choice={choice} asksFirst={asksFirst && helper !== 'terminal'} />
    </div>
  )
}

function OnboardingRunsOn({
  choice,
  asksFirst
}: {
  choice: AgentChoice
  asksFirst: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const { agent, agents, checking, setAgent, checkAgain, freeStarter } = choice
  const settingUpFree = freeStarter?.status === 'setting_up'
  if (checking && !settingUpFree) {
    return (
      <p role="status" className="flex h-8 items-center gap-2 text-sm text-muted-foreground">
        <LoadingSpinner className="size-4" />
        {t('components.onboarding.helper.checking', 'Looking for the agents you have…')}
      </p>
    )
  }
  if (!agent) {
    return (
      <div className="space-y-3 rounded-lg border border-border bg-muted/50 px-3.5 py-3">
        {settingUpFree ? (
          <div role="status" className="space-y-1">
            <p className="flex items-center gap-2 text-sm font-medium text-card-foreground">
              <LoadingSpinner className="size-4" />
              {t(
                'components.onboarding.helper.freeStarterSettingUp',
                'Setting up OpenCode free starter (no account needed)…'
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              {t(
                'components.onboarding.helper.freeStarterProgressHint',
                'Downloading OpenCode once (~15–30s). No account or API key required.'
              )}
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-1">
              <p className="text-sm font-medium text-card-foreground">
                {t(
                  'components.onboarding.helper.freeStarterLead',
                  'Start free right now with OpenCode Zen — no account or API key needed.'
                )}
              </p>
              <p className="text-xs text-muted-foreground">
                {t(
                  'components.onboarding.helper.noAgent',
                  'No agent for this one yet. Install Claude Code, or another agent you use, then check again.'
                )}
              </p>
            </div>
            {freeStarter?.error ? (
              <p role="alert" className="text-xs text-destructive">
                {freeStarter.error}
              </p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {freeStarter ? (
                <Button size="sm" onClick={freeStarter.start}>
                  {freeStarter.status === 'error'
                    ? t('components.onboarding.helper.freeStarterRetry', 'Try again')
                    : t(
                        'components.onboarding.helper.startFreeNoAccount',
                        'Start free (no account)'
                      )}
                </Button>
              ) : null}
              <Button
                size="sm"
                variant="outline"
                onClick={() => void openAppHttpLink(INSTALL_GUIDE_URL, { destination: 'system' })}
              >
                {t('components.onboarding.helper.installGuide', 'How to install')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void openAppHttpLink(INSTALL_CODEX_URL, { destination: 'system' })}
              >
                {t('components.onboarding.helper.connectCodex', 'Connect Codex')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => void openAppHttpLink(INSTALL_GEMINI_URL, { destination: 'system' })}
              >
                {t('components.onboarding.helper.connectGemini', 'Connect Gemini')}
              </Button>
              <Button size="sm" variant="ghost" onClick={checkAgain}>
                {t('components.onboarding.helper.checkAgain', 'Check again')}
              </Button>
            </div>
          </>
        )}
      </div>
    )
  }
  return (
    <div className="flex flex-wrap items-center gap-x-1 text-sm text-muted-foreground">
      <span>{t('components.onboarding.helper.runsOn', 'Runs on')}</span>
      {agents.length > 1 ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="ghost">
              <AgentIcon agent={agent} size={16} />
              {getAgentLabel(agent)}
              <ChevronDown className="text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="z-[110]">
            <DropdownMenuRadioGroup value={agent}>
              {agents.map((id) => (
                <DropdownMenuRadioItem key={id} value={id} onSelect={() => setAgent(id)}>
                  <AgentIcon agent={id} size={16} />
                  {getAgentLabel(id)}
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <span className="flex h-8 items-center gap-2 px-1 font-medium text-foreground">
          <AgentIcon agent={agent} size={16} />
          {getAgentLabel(agent)}
        </span>
      )}
      {asksFirst ? (
        <span className="w-full">
          {t(
            'components.onboarding.helper.asksFirst',
            'It asks before it runs commands or changes files.'
          )}
        </span>
      ) : null}
    </div>
  )
}
