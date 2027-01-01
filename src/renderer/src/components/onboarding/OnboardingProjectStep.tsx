import { Check, ChevronRight, Compass, FolderOpen, GitBranch } from 'lucide-react'
import { AgentIcon } from '@/components/agent/icons/AgentIcon'
import { formatTimeAgo } from '@/components/right-sidebar/ai-vault/session-list/ai-vault-session-time'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { getRepoHostIdentity } from '../../../../shared/repository/repo-host-identity'
import type { Repo } from '../../../../shared/repository/repo-types'
import type { FoundProject } from './found-projects'
import {
  OnboardingOptionIcon,
  OnboardingOptionList,
  OnboardingOptionRow
} from './OnboardingOptionRow'

const SHOWN_PROJECTS = 4
const SHOWN_AGENTS = 3

type AddActions = {
  adding: boolean
  startedFresh?: boolean
  onOpenFolder: () => void
  onAddOther: () => void
  onStartFresh: () => void
}

export function OnboardingProjectStep({
  project,
  projects,
  found,
  onPick,
  onPickFound,
  ...actions
}: AddActions & {
  project: Repo | null
  projects: readonly Repo[]
  /** Not in Ceruden yet, but agents worked there before; null while still looking. */
  found: readonly FoundProject[] | null
  onPick: (project: Repo) => void
  onPickFound: (project: FoundProject) => void
}): React.JSX.Element {
  const t = useTranslate()
  const { adding } = actions
  if (found === null) {
    return (
      <div className="space-y-4">
        <OnboardingOptionList>
          <p
            role="status"
            className="flex h-49 items-center justify-center gap-2 text-sm text-muted-foreground"
          >
            <LoadingSpinner className="size-4" />
            {t('components.onboarding.project.looking', 'Looking for projects you’ve worked on…')}
          </p>
        </OnboardingOptionList>
        <OnboardingAddButtons {...actions} />
      </div>
    )
  }
  const added = projects.slice(0, SHOWN_PROJECTS)
  if (project && !added.includes(project)) {
    added.push(project)
  }
  const addedPaths = new Set(projects.map((repo) => repo.path))
  const others = found
    .filter((entry) => !addedPaths.has(entry.path))
    .slice(0, Math.max(0, SHOWN_PROJECTS - added.length))
  if (added.length + others.length === 0) {
    return <OnboardingAddRows {...actions} />
  }
  const next = <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
  const folder = (
    <OnboardingOptionIcon>
      <FolderOpen />
    </OnboardingOptionIcon>
  )
  return (
    <div className="space-y-4">
      <OnboardingOptionList>
        {added.map((entry) => {
          const selected = entry === project
          return (
            <OnboardingOptionRow
              key={getRepoHostIdentity(entry)}
              disabled={adding}
              data-state={selected ? 'checked' : undefined}
              aria-pressed={selected}
              picture={folder}
              title={entry.displayName}
              detail={<span className="block truncate">{entry.path}</span>}
              trailing={selected ? <Check className="size-4 shrink-0" /> : next}
              onClick={() => onPick(entry)}
            />
          )
        })}
        {others.map((entry) => (
          <OnboardingOptionRow
            key={entry.path}
            title={entry.name}
            detail={
              <span className="block truncate">
                {[formatTimeAgo(entry.chats[0].at, t), entry.lastTitle].filter(Boolean).join(' · ')}
              </span>
            }
            disabled={adding}
            picture={folder}
            trailing={
              <>
                <span className="flex shrink-0 items-center gap-1.5">
                  {entry.agents.slice(0, SHOWN_AGENTS).map((agent) => (
                    <AgentIcon key={agent} agent={agent} size={16} />
                  ))}
                </span>
                {next}
              </>
            }
            onClick={() => onPickFound(entry)}
          />
        ))}
      </OnboardingOptionList>
      <OnboardingAddButtons {...actions} />
      {others.length > 0 ? (
        <p className="text-xs text-muted-foreground">
          {t(
            'components.onboarding.project.foundNote',
            'Found in your agents’ history on this computer. It stays here.'
          )}
        </p>
      ) : null}
    </div>
  )
}

/** The same three ways in, kept quiet under the projects already found. */
function OnboardingAddButtons({
  adding,
  startedFresh = false,
  onOpenFolder,
  onAddOther,
  onStartFresh
}: AddActions) {
  const t = useTranslate()
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="outline" disabled={adding} onClick={onOpenFolder}>
        {adding ? <LoadingSpinner /> : <FolderOpen />}
        {t('components.onboarding.project.openFolder', 'Open a folder')}
      </Button>
      <Button size="sm" variant="outline" disabled={adding} onClick={onAddOther}>
        <GitBranch />
        {t('components.onboarding.project.clone', 'Clone or connect')}
      </Button>
      <Button
        size="sm"
        variant={startedFresh ? 'secondary' : 'ghost'}
        aria-pressed={startedFresh}
        disabled={adding}
        onClick={onStartFresh}
      >
        {startedFresh ? <Check className="size-3.5" /> : null}
        {t('components.onboarding.project.fresh', 'Start from nothing')}
      </Button>
    </div>
  )
}

function OnboardingAddRows({
  adding,
  startedFresh = false,
  onOpenFolder,
  onAddOther,
  onStartFresh
}: AddActions) {
  const t = useTranslate()
  const next = <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
  return (
    <OnboardingOptionList>
      <OnboardingOptionRow
        disabled={adding}
        picture={
          <OnboardingOptionIcon>
            {adding ? <LoadingSpinner /> : <FolderOpen />}
          </OnboardingOptionIcon>
        }
        title={t('components.onboarding.project.openFolder', 'Open a folder')}
        detail={t(
          'components.onboarding.project.openFolderDetail',
          'A repo or any folder on this computer'
        )}
        trailing={next}
        onClick={onOpenFolder}
      />
      <OnboardingOptionRow
        disabled={adding}
        picture={
          <OnboardingOptionIcon>
            <GitBranch />
          </OnboardingOptionIcon>
        }
        title={t('components.onboarding.project.clone', 'Clone or connect')}
        detail={t(
          'components.onboarding.project.cloneDetail',
          'From GitHub, a link, or another computer'
        )}
        trailing={next}
        onClick={onAddOther}
      />
      <OnboardingOptionRow
        disabled={adding}
        data-state={startedFresh ? 'checked' : undefined}
        aria-pressed={startedFresh}
        picture={
          <OnboardingOptionIcon>
            <Compass />
          </OnboardingOptionIcon>
        }
        title={t('components.onboarding.project.fresh', 'Start from nothing')}
        detail={t(
          'components.onboarding.project.freshDetail',
          'Try it in an empty folder and add your project later'
        )}
        trailing={startedFresh ? <Check className="size-4 shrink-0" /> : next}
        onClick={onStartFresh}
      />
    </OnboardingOptionList>
  )
}
