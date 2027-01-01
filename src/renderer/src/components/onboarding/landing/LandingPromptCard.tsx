import { useEffect, useRef } from 'react'
import { ArrowUp, ChevronDown, Folder, Sparkles } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { getAgentLabel } from '@/lib/agent-catalog/agent-catalog'
import { isImeCompositionKeyDown } from '@/lib/text-input/ime/ime-composition-keyboard-event'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'
import type { Repo } from '../../../../../shared/repository/repo-types'
import type { FreeStarterController } from '../use-free-starter-setup'

const STARTER_PROJECT_VALUE = '__starter__'

export function LandingPromptCard({
  prompt,
  onPromptChange,
  onSubmit,
  launching,
  agent,
  readyAgents,
  detecting,
  onSelectAgent,
  projects,
  selectedProject,
  onSelectProject,
  projectScoped,
  freeStarter,
  onConnectAgent
}: {
  prompt: string
  onPromptChange: (value: string) => void
  onSubmit: () => void
  launching: boolean
  agent: TuiAgent | null
  readyAgents: readonly TuiAgent[]
  detecting: boolean
  onSelectAgent: (agent: TuiAgent) => void
  projects: readonly Repo[]
  selectedProject: Repo | null
  onSelectProject: (repo: Repo | null) => void
  projectScoped: boolean
  freeStarter: FreeStarterController
  onConnectAgent: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const modalOpen = useAppStoreKey('activeModal', (modal) => modal !== 'none')
  const hasReadyAgent = agent !== null
  const showInteractiveComposer = hasReadyAgent || detecting
  const settingUpFree = freeStarter.status === 'setting_up'

  useEffect(() => {
    const node = textareaRef.current
    if (!node || !showInteractiveComposer || modalOpen) {
      return
    }
    node.focus({ preventScroll: true })
  }, [modalOpen, showInteractiveComposer])

  useEffect(() => {
    const node = textareaRef.current
    if (!node) {
      return
    }
    node.style.height = 'auto'
    node.style.height = `${Math.min(node.scrollHeight, 176)}px`
  }, [prompt])

  const projectPickerValue = selectedProject?.id ?? STARTER_PROJECT_VALUE

  return (
    <div
      data-landing-prompt-card=""
      className="w-full rounded-xl border border-border bg-card shadow-xs transition-[border-color,box-shadow] focus-within:border-muted-foreground/40 focus-within:ring-2 focus-within:ring-ring/30"
    >
      {showInteractiveComposer ? (
        <>
          <div className="px-4 pt-3.5 pb-2">
            <textarea
              ref={textareaRef}
              rows={2}
              value={prompt}
              disabled={launching}
              aria-label={t('components.landing.heading', 'What should we work on?')}
              placeholder={t(
                'components.landing.promptPlaceholder',
                'Ask anything, describe a change, or start a task...'
              )}
              onChange={(event) => onPromptChange(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  !event.shiftKey &&
                  !event.altKey &&
                  !event.ctrlKey &&
                  !event.metaKey &&
                  !isImeCompositionKeyDown(event)
                ) {
                  event.preventDefault()
                  if (hasReadyAgent && prompt.trim() && !launching) {
                    onSubmit()
                  }
                }
              }}
              className="scrollbar-sleek max-h-44 min-h-[52px] w-full resize-none bg-transparent text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-60"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-3 py-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              {agent ? (
                readyAgents.length > 1 ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" size="xs" variant="ghost-muted" disabled={launching}>
                        <AgentIcon agent={agent} size={14} />
                        <span className="max-w-[130px] truncate">{getAgentLabel(agent)}</span>
                        <ChevronDown className="size-3 text-muted-foreground" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start">
                      <DropdownMenuRadioGroup value={agent}>
                        {readyAgents.map((id) => (
                          <DropdownMenuRadioItem
                            key={id}
                            value={id}
                            onSelect={() => onSelectAgent(id)}
                          >
                            <AgentIcon agent={id} size={14} />
                            {getAgentLabel(id)}
                          </DropdownMenuRadioItem>
                        ))}
                      </DropdownMenuRadioGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : (
                  <span className="inline-flex h-6 items-center gap-1.5 px-1.5 text-xs text-muted-foreground">
                    <AgentIcon agent={agent} size={14} />
                    <span>{getAgentLabel(agent)}</span>
                  </span>
                )
              ) : (
                <span
                  role="status"
                  className="inline-flex h-6 items-center gap-1.5 px-1.5 text-xs text-muted-foreground"
                >
                  <LoadingSpinner className="size-3" />
                  <span>
                    {t('components.landing.checkingAgents', 'Checking available agents...')}
                  </span>
                </span>
              )}

              {projectScoped && selectedProject ? (
                <span className="inline-flex h-6 items-center gap-1.5 px-1.5 text-xs text-muted-foreground">
                  <Folder className="size-3 shrink-0" />
                  <span className="max-w-[160px] truncate">{selectedProject.displayName}</span>
                </span>
              ) : projects.length > 0 ? (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button type="button" size="xs" variant="ghost-muted" disabled={launching}>
                      <Folder className="size-3 shrink-0" />
                      <span className="max-w-[150px] truncate">
                        {selectedProject
                          ? selectedProject.displayName
                          : t('components.landing.starterWorkspace', 'Starter workspace')}
                      </span>
                      <ChevronDown className="size-3 text-muted-foreground" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    <DropdownMenuRadioGroup value={projectPickerValue}>
                      <DropdownMenuRadioItem
                        value={STARTER_PROJECT_VALUE}
                        onSelect={() => onSelectProject(null)}
                      >
                        {t('components.landing.starterWorkspace', 'Starter workspace')}
                      </DropdownMenuRadioItem>
                      {projects.map((repo) => (
                        <DropdownMenuRadioItem
                          key={repo.id}
                          value={repo.id}
                          onSelect={() => onSelectProject(repo)}
                        >
                          <span className="max-w-[200px] truncate">{repo.displayName}</span>
                        </DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : null}
            </div>

            <Button
              type="button"
              variant="composer-primary"
              size="icon-round-compact"
              disabled={!hasReadyAgent || !prompt.trim() || launching}
              onClick={onSubmit}
              aria-label={t('components.landing.sendPrompt', 'Start chat')}
            >
              {launching ? (
                <LoadingSpinner className="size-3.5" />
              ) : (
                <ArrowUp className="size-3.5" />
              )}
            </Button>
          </div>
        </>
      ) : (
        <>
          <div className="space-y-1.5 px-4 pt-4 pb-3">
            <p className="text-sm text-muted-foreground">
              {t(
                'components.landing.noAgentPromptHint',
                'Connect an agent or start free to send your first prompt.'
              )}
            </p>
            {freeStarter.error ? (
              <p role="alert" className="text-xs text-destructive">
                {freeStarter.error}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 px-3 py-2.5">
            {settingUpFree ? (
              <div
                role="status"
                className="flex items-center gap-2 px-1 text-xs text-muted-foreground"
              >
                <LoadingSpinner className="size-3.5 shrink-0" />
                <span>
                  {t(
                    'components.onboarding.helper.freeStarterSettingUp',
                    'Setting up your free AI agent (no account needed)…'
                  )}
                </span>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="default" onClick={freeStarter.start}>
                  <Sparkles className="size-3.5" />
                  {freeStarter.status === 'error'
                    ? t('components.onboarding.helper.freeStarterRetry', 'Try again')
                    : t(
                        'components.onboarding.helper.startFreeNoAccount',
                        'Start free (no account)'
                      )}
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={onConnectAgent}>
                  {t('components.landing.connectAgent', 'Connect an agent')}
                </Button>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  )
}
