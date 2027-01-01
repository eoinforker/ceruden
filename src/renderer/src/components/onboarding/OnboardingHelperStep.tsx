import { useState } from 'react'
import { Check, ChevronDown, ChevronRight, MessageSquare, Plus, SquareTerminal } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { BotTemplateMascot } from '@/components/bots/templates/BotTemplateMascot'
import { Button } from '@/components/ui/button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible'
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
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import { botTemplateWord } from '../../../../shared/bots/bot-template-text'
import {
  ONBOARDING_BOT_IDS,
  onboardingBotLine,
  onboardingBotTemplate,
  type OnboardingHelper
} from './onboarding-first-tasks'
import { OnboardingAgentSetupPanel } from './OnboardingAgentSetupPanel'
import {
  OnboardingOptionIcon,
  OnboardingOptionList,
  OnboardingOptionRadio
} from './OnboardingOptionRow'
import type { FreeStarterController } from './use-free-starter-setup'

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
  onHelperChange,
  onOpenAccountsSettings
}: {
  helper: OnboardingHelper
  botsEnabled: boolean
  choice: AgentChoice
  /** Chats still ask before commands and edits, so the page can say so. */
  asksFirst: boolean
  onHelperChange: (helper: OnboardingHelper) => void
  onOpenAccountsSettings?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const bots = botsEnabled ? ONBOARDING_BOT_IDS : []
  const helpers: readonly OnboardingHelper[] = ['chat', ...bots, 'terminal']
  const [moreOpen, setMoreOpen] = useState(helper !== 'chat')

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
        <OnboardingOptionList>
          <OnboardingOptionRadio
            value="chat"
            picture={
              <OnboardingOptionIcon>
                <MessageSquare />
              </OnboardingOptionIcon>
            }
            title={t('components.onboarding.helper.startChatting', 'Start chatting')}
            detail={t(
              'components.onboarding.helper.startChattingDetail',
              'Ask questions, build things, or work on files in plain English.'
            )}
            trailing={helper === 'chat' ? <Check className="size-4 shrink-0" /> : null}
          />
        </OnboardingOptionList>

        <OnboardingRunsOn
          choice={choice}
          asksFirst={asksFirst && helper !== 'terminal'}
          onOpenAccountsSettings={onOpenAccountsSettings}
        />

        <div className="pt-1">
          <Collapsible open={moreOpen} onOpenChange={setMoreOpen}>
            <CollapsibleTrigger asChild>
              <button
                type="button"
                className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none rounded-sm"
              >
                {moreOpen ? (
                  <ChevronDown className="size-3.5 shrink-0" />
                ) : (
                  <ChevronRight className="size-3.5 shrink-0" />
                )}
                {bots.length > 0
                  ? t(
                      'components.onboarding.helper.moreOptions',
                      'Or start with a specialist bot or terminal'
                    )
                  : t('components.onboarding.helper.moreTerminal', 'Or start in a terminal')}
              </button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <div className="mt-2.5 space-y-3">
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
                  <OnboardingOptionRadio
                    value="terminal"
                    picture={
                      <span className="grid w-10 shrink-0 place-items-center text-muted-foreground [&_svg]:size-4">
                        <SquareTerminal />
                      </span>
                    }
                    title={t(
                      'components.onboarding.helper.terminal',
                      'Just an agent, in a terminal'
                    )}
                    trailing={helper === 'terminal' ? <Check className="size-4 shrink-0" /> : null}
                  />
                </OnboardingOptionList>
              </div>
            </CollapsibleContent>
          </Collapsible>
        </div>
      </RadioGroup>
    </div>
  )
}

function OnboardingRunsOn({
  choice,
  asksFirst,
  onOpenAccountsSettings
}: {
  choice: AgentChoice
  asksFirst: boolean
  onOpenAccountsSettings?: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const { agent, agents, checking, setAgent, checkAgain, freeStarter } = choice
  const [addAnotherOpen, setAddAnotherOpen] = useState(false)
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
      <OnboardingAgentSetupPanel
        activeAgent={agent}
        detectedAgents={agents}
        freeStarter={freeStarter}
        onSelectAgent={setAgent}
        onCheckAgain={checkAgain}
        onOpenAccountsSettings={onOpenAccountsSettings}
      />
    )
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-1 gap-y-1 text-sm text-muted-foreground">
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
        <Button
          size="sm"
          variant="ghost-muted"
          className="ml-auto"
          aria-expanded={addAnotherOpen}
          onClick={() => setAddAnotherOpen((open) => !open)}
        >
          <Plus className="size-3.5" />
          {t('components.onboarding.helper.addAnother', 'Add another agent')}
        </Button>
        {asksFirst ? (
          <span className="w-full text-xs">
            {t(
              'components.onboarding.helper.asksFirst',
              'It asks before it runs commands or changes files.'
            )}
          </span>
        ) : null}
      </div>
      {addAnotherOpen ? (
        <OnboardingAgentSetupPanel
          compact
          activeAgent={agent}
          detectedAgents={agents}
          freeStarter={freeStarter}
          onSelectAgent={(picked) => {
            setAgent(picked)
            setAddAnotherOpen(false)
          }}
          onCheckAgain={checkAgain}
          onOpenAccountsSettings={onOpenAccountsSettings}
        />
      ) : null}
    </div>
  )
}
