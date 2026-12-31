import { ArrowUp, Check, FolderOpen } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { BotTemplateMascot } from '@/components/bots/templates/BotTemplateMascot'
import { BotAppBrandLogo } from '@/components/bots/apps/BotAppBrandLogo'
import { LivingMascot } from '@/components/bots/LivingMascot'
import { useTranslate } from '@/i18n/use-translate'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import { cn } from '@/lib/class-names'
import type { TuiAgent } from '../../../../shared/agent-launch/catalog/tui-agent'
import type { BotTemplate } from '../../../../shared/bots/bot-templates'
import { botTemplateWord } from '../../../../shared/bots/bot-template-text'
import { CerudenMark } from '../studio/CerudenMark'
import { OnboardingBotPattern } from './OnboardingBotPattern'
import { OnboardingCrew } from './OnboardingCrew'
import type { FoundChat } from './found-projects'
import {
  ONBOARDING_BOT_IDS,
  onboardingBotTemplate,
  type OnboardingHelper
} from './onboarding-first-tasks'
import type { OnboardingTool } from './use-onboarding-tools'
import type { StepId } from './use-onboarding-flow-types'

const ENTER =
  'animate-in fade-in slide-in-from-bottom-2 fill-mode-backwards duration-500 motion-reduce:animate-none'

const PREVIEW_TOOLS = 6

function enterDelay(index: number): React.CSSProperties {
  return { animationDelay: `${index * 90}ms` }
}

type PreviewProps = {
  step: StepId
  helper: OnboardingHelper
  agent: TuiAgent | null
  asksFirst: boolean
  projectNames: readonly string[]
  pickedName: string | null
  chats: readonly FoundChat[]
  tools: readonly OnboardingTool[]
  task: string
}

/** The app they are about to open, already holding their own projects, chats and first task. */
export function OnboardingPreview(props: PreviewProps): React.JSX.Element {
  const { step, helper, agent } = props
  const t = useTranslate()
  const early = step === 'project' || step === 'tools'
  const template = early ? null : onboardingBotTemplate(helper)
  const name = template
    ? botTemplateWord(template, 'name', t)
    : !early && agent
      ? getAgentLabel(agent)
      : step === 'tools'
        ? t('components.onboarding.tools.label', 'Your tools')
        : t('components.onboarding.preview.recent', 'Recent chats')
  if (step === 'helper' && template) {
    return <PreviewBot key={template.id} template={template} />
  }
  return (
    <aside
      aria-hidden
      className="pointer-events-none relative hidden w-1/2 shrink-0 overflow-hidden border-l border-border bg-sidebar select-none lg:block"
    >
      <div className="absolute top-6 left-20">
        <OnboardingCrew
          shown={step === 'project' ? 'all' : step === 'tools' ? 'visitor' : helper}
        />
      </div>
      <div className="absolute top-32 -right-16 bottom-14 left-14 flex animate-in overflow-hidden rounded-xl border border-border bg-background shadow-floating duration-700 fade-in slide-in-from-right-8 motion-reduce:animate-none">
        <PreviewSidebar {...props} />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border px-4 text-sm font-medium">
            <HelperFace template={template} agent={early ? null : agent} />
            {name}
          </div>
          <div key={`${step}:${helper}`} className="mr-16 flex min-h-0 flex-1 flex-col p-5">
            {step === 'project' ? (
              <PreviewChats chats={props.chats} />
            ) : step === 'tools' ? (
              <PreviewTools tools={props.tools} />
            ) : step === 'helper' ? (
              <PreviewIntro {...props} />
            ) : (
              <PreviewTask {...props} />
            )}
          </div>
          <div className="mt-0 mr-20 mb-4 ml-4 flex h-20 shrink-0 items-end justify-between rounded-xl border border-border bg-card p-3">
            <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
              {agent ? (
                <>
                  <AgentIcon agent={agent} size={14} />
                  {getAgentLabel(agent)}
                </>
              ) : null}
            </span>
            <span className="grid size-7 place-items-center rounded-full bg-primary text-primary-foreground">
              <ArrowUp className="size-4" />
            </span>
          </div>
        </div>
      </div>
    </aside>
  )
}

/** The picked bot with the whole side to itself, in its own color. */
function PreviewBot({ template }: { template: BotTemplate }): React.JSX.Element {
  return (
    <aside
      aria-hidden
      className="relative hidden w-1/2 shrink-0 animate-in overflow-hidden duration-300 fade-in select-none motion-reduce:animate-none lg:block"
      style={{ background: template.color }}
    >
      <OnboardingBotPattern templateId={template.id} />
      <div className="absolute inset-x-0 bottom-0 flex animate-in justify-center duration-500 slide-in-from-bottom-1/2 motion-reduce:animate-none">
        <LivingMascot id={template.mascot} className="size-120 max-w-none shrink-0" />
      </div>
    </aside>
  )
}

function HelperFace({
  template,
  agent
}: {
  template: BotTemplate | null
  agent: TuiAgent | null
}): React.JSX.Element | null {
  if (template) {
    return <BotTemplateMascot template={template} className="size-5 rounded-md" />
  }
  return agent ? <AgentIcon agent={agent} size={16} /> : null
}

function PreviewSidebar({ step, helper, projectNames, pickedName }: PreviewProps) {
  const t = useTranslate()
  return (
    <div className="flex w-52 shrink-0 flex-col gap-5 border-r border-border bg-sidebar p-3 text-xs">
      <CerudenMark className="mx-1.5 mt-1 size-4" />
      <div className="space-y-0.5">
        <p className="px-1.5 pb-1 text-muted-foreground">
          {t('components.onboarding.preview.bots', 'Bots')}
        </p>
        {ONBOARDING_BOT_IDS.map((id) => {
          const bot = onboardingBotTemplate(id)
          return bot ? (
            <div
              key={id}
              className={cn(
                'flex items-center gap-2 rounded-md px-1.5 py-1.5 transition-colors duration-300',
                step !== 'project' &&
                  step !== 'tools' &&
                  helper === id &&
                  'bg-sidebar-accent font-medium'
              )}
            >
              <BotTemplateMascot template={bot} className="size-5 rounded-md" />
              <span className="truncate">{botTemplateWord(bot, 'name', t)}</span>
            </div>
          ) : null
        })}
      </div>
      {projectNames.length > 0 ? (
        <div className="space-y-0.5">
          <p className="px-1.5 pb-1 text-muted-foreground">
            {t('components.onboarding.preview.projects', 'Projects')}
          </p>
          {projectNames.map((name, index) => (
            <div
              key={name}
              style={enterDelay(index)}
              className={cn(
                'flex items-center gap-2 rounded-md px-1.5 py-1.5',
                ENTER,
                name === pickedName && 'bg-sidebar-accent font-medium'
              )}
            >
              <FolderOpen className="size-3.5 shrink-0 text-muted-foreground" />
              <span className="truncate">{name}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}

function PreviewChats({ chats }: { chats: readonly FoundChat[] }) {
  const t = useTranslate()
  const titled = chats.filter((chat) => chat.title !== null)
  if (titled.length === 0) {
    return (
      <p className="m-auto text-sm text-muted-foreground">
        {t('components.onboarding.preview.noChats', 'Your chats show up here.')}
      </p>
    )
  }
  return (
    <div className="space-y-1">
      {titled.map((chat, index) => (
        <div
          key={chat.id}
          style={enterDelay(index)}
          className={cn('flex items-center gap-3 rounded-lg px-2 py-2.5 text-sm', ENTER)}
        >
          <span className="shrink-0">
            <AgentIcon agent={chat.agent} size={16} />
          </span>
          <span className="truncate">{chat.title}</span>
        </div>
      ))}
    </div>
  )
}

function PreviewTools({ tools }: { tools: readonly OnboardingTool[] }) {
  return (
    <ul className="space-y-1 text-foreground">
      {tools.slice(0, PREVIEW_TOOLS).map((tool, index) => (
        <li
          key={tool.id}
          style={enterDelay(index)}
          className={cn('flex items-center gap-3 rounded-lg px-2 py-2', ENTER)}
        >
          <BotAppBrandLogo app={tool} size="md" />
          <span className="min-w-0 flex-1">
            <span className="block text-sm font-medium">{tool.name}</span>
            <span className="block truncate text-xs text-muted-foreground">{tool.line}</span>
          </span>
          {tool.state === 'connected' ? <Check className="size-4 shrink-0" /> : null}
        </li>
      ))}
    </ul>
  )
}

function PreviewIntro({ helper, agent, asksFirst }: PreviewProps) {
  const t = useTranslate()
  return (
    <div className={cn('m-auto flex max-w-72 flex-col items-center gap-3 text-center', ENTER)}>
      {agent ? <AgentIcon agent={agent} size={40} /> : null}
      <p className="text-2xl font-semibold tracking-tight">{agent ? getAgentLabel(agent) : null}</p>
      <p className="text-sm text-muted-foreground">
        {asksFirst && helper !== 'terminal'
          ? t(
              'components.onboarding.helper.asksFirst',
              'It asks before it runs commands or changes files.'
            )
          : null}
      </p>
    </div>
  )
}

function PreviewTask({ helper, asksFirst, pickedName, task }: PreviewProps) {
  const t = useTranslate()
  const steps = [
    pickedName
      ? t('components.onboarding.preview.reads', 'Reads {{project}}', { project: pickedName })
      : t('components.onboarding.preview.sets', 'Sets up a place to work'),
    asksFirst && helper !== 'terminal'
      ? t('components.onboarding.preview.asks', 'Asks you before it runs anything')
      : t('components.onboarding.preview.works', 'Runs what it needs'),
    t('components.onboarding.preview.shows', 'Shows you what it found')
  ]
  return (
    <div className="space-y-6">
      {task.trim() ? (
        <p
          className={cn(
            'ml-auto line-clamp-6 w-fit max-w-80 rounded-2xl bg-accent px-4 py-2.5 text-sm break-words',
            ENTER
          )}
        >
          {task}
        </p>
      ) : null}
      <ol className="space-y-3 text-sm text-muted-foreground">
        {steps.map((line, index) => (
          <li
            key={line}
            style={enterDelay(index + 3)}
            className={cn('flex items-center gap-3', ENTER)}
          >
            <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground/50" />
            {line}
          </li>
        ))}
      </ol>
    </div>
  )
}
