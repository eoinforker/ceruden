import { Suspense, useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ExternalLink, FolderPlus, GitBranchPlus, Star, X } from 'lucide-react'
import { cn } from '../../../lib/class-names'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import type { TuiAgent } from '../../../../../shared/agent-launch/catalog/tui-agent'
import type { Repo } from '../../../../../shared/repository/repo-types'
import {
  dismissPreflightIssue,
  gitProjectKeys,
  githubProjectKeys,
  isPreflightIssueDismissed
} from './landing-preflight-dismissal'
import { useMountedRef } from '@/hooks/useMountedRef'
import { NewWorkspaceComposerModal } from '@/components/new-workspace/composer/new-workspace-composer-modal-preload'
import { useTranslate } from '@/i18n/use-translate'
import { hasGitHubBackedProject, type PreflightIssue } from './landing-preflight-issues'
import { useLandingPreflightRuntime } from './landing-preflight-runtime'
import { useLandingCerudenStarState, type LandingStarState } from './landing-github-star-state'
import { openAppHttpLink } from '@/lib/browser/navigation/app-http-link-open'
import { isStarterProject } from '@/lib/agent-session/launch/thread-place'
import {
  findProjectWindowRepo,
  openProjectWindowCreateComposer
} from '@/lib/workspace/creation/project-window-create-target'
import {
  isProjectWindow,
  useCurrentWindowProjectClaim
} from '@/lib/workspace/ownership/window-ownership-client'
import { appStoreActions } from '@/store/actions'
import { lazyWithRetry as lazy } from '@/app-shell/startup/lazy-with-retry'
import { Button } from '@/components/ui/button'
import { CerudenMark } from '../../studio/CerudenMark'
import { startOnboardingAgent } from '../onboarding-start'
import { useFreeStarterSetup } from '../use-free-starter-setup'
import { useReadyAgents } from '../use-ready-agents'
import { LandingPromptCard } from './LandingPromptCard'

// Do not deep-link to /stargazers: GitHub 404s that page for users without repo write access.
const CERUDEN_GITHUB_URL = 'https://github.com/eoinforker/ceruden'

async function runOnboardingPromptLaunch({
  targetAgent,
  selectedProject,
  taskText,
  onSuccess,
  onFinally
}: {
  targetAgent: TuiAgent
  selectedProject: Repo | null
  taskText?: string
  onSuccess: () => void
  onFinally: () => void
}): Promise<void> {
  try {
    await startOnboardingAgent(targetAgent, selectedProject, taskText)
    onSuccess()
  } finally {
    onFinally()
  }
}

type StarButtonProps = {
  hasRepos: boolean
  state: LandingStarState
  setState: React.Dispatch<React.SetStateAction<LandingStarState>>
}

function GitHubStarButton({
  hasRepos,
  state,
  setState
}: StarButtonProps): React.JSX.Element | null {
  const t = useTranslate()
  const [menuOpen, setMenuOpen] = useState(false)
  const wrapperRef = useRef<HTMLDivElement | null>(null)
  const mountedRef = useMountedRef()

  useEffect(() => {
    if (!menuOpen) {
      return
    }
    const onDocClick = (e: MouseEvent): void => {
      if (!wrapperRef.current?.contains(e.target as Node)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [menuOpen])

  const handleClick = async (): Promise<void> => {
    if (state === 'starred') {
      setMenuOpen((v) => !v)
      return
    }
    if (state === 'web-fallback') {
      await window.api.shell.openUrl(CERUDEN_GITHUB_URL)
      return
    }
    if (state !== 'not-starred') {
      return
    }
    setState('starred')
    const ok = await window.api.gh.starCeruden('landing')
    if (!ok) {
      if (mountedRef.current) {
        setState('web-fallback')
      }
      return
    }
    // Starring anywhere must complete the nag so later thresholds cannot prompt again.
    await window.api.starNag.complete()
  }

  if (state === 'hidden' || (state === 'starred' && hasRepos)) {
    return null
  }

  return (
    <div ref={wrapperRef} className="relative inline-block">
      <Button
        variant="ghost-muted"
        size="sm"
        className={cn(state === 'loading' && 'invisible')}
        onClick={handleClick}
        onContextMenu={(event) => {
          if (state === 'starred') {
            event.preventDefault()
            setMenuOpen(true)
          }
        }}
        disabled={state === 'loading'}
      >
        {state === 'web-fallback' ? (
          <ExternalLink />
        ) : (
          <Star className={cn(state === 'starred' && 'fill-current')} />
        )}
        {state === 'starred'
          ? t('auto.components.Landing.ec43b38ba7', 'Starred on GitHub')
          : state === 'web-fallback'
            ? t('auto.components.Landing.157bb5ecbb', 'Open GitHub')
            : t('auto.components.Landing.0d0ace8861', 'Star on GitHub')}
      </Button>
      {state === 'starred' && menuOpen && (
        <div className="absolute right-0 bottom-[calc(100%+4px)] z-10 min-w-[100px] rounded-md border border-border bg-popover py-1 shadow-floating">
          <button
            className="w-full px-3 py-1.5 text-left text-[13px] text-foreground hover:bg-muted"
            onClick={() => {
              setMenuOpen(false)
              setState('hidden')
            }}
          >
            {t('auto.components.Landing.c1cf168479', 'Hide')}
          </button>
        </div>
      )}
    </div>
  )
}

const GitHubSignInTerminal = lazy(() =>
  import('./GitHubSignInTerminal').then((module) => ({ default: module.GitHubSignInTerminal }))
)

function dismissedPreflightIssueIds(issues: PreflightIssue[], repos: readonly Repo[]): Set<string> {
  return new Set(
    issues
      .filter((issue) => issue.dismissible && isPreflightIssueDismissed(issue.id, repos))
      .map((issue) => issue.id)
  )
}

function PreflightBanner({
  issues,
  repos
}: {
  issues: PreflightIssue[]
  repos: readonly Repo[]
}): React.JSX.Element | null {
  const t = useTranslate()
  // Recheck dismissals when the Git or GitHub project set changes so expired nudges can reappear.
  const projectKey = `${githubProjectKeys(repos).join('|')}::${gitProjectKeys(repos).join('|')}`
  const [dismissed, setDismissed] = useState<Set<string>>(() =>
    dismissedPreflightIssueIds(issues, repos)
  )

  const [signingIn, setSigningIn] = useState(false)

  // Reseed only when matching projects change; issues identity is stable and would reset transient dismissals each render.
  const reseedDismissed = useEffectEvent(() =>
    setDismissed(dismissedPreflightIssueIds(issues, repos))
  )
  useEffect(() => {
    reseedDismissed()
  }, [projectKey])

  const visibleIssues = issues.filter((issue) => !dismissed.has(issue.id))
  if (visibleIssues.length === 0) {
    return null
  }

  const dismiss = (issue: PreflightIssue): void => {
    dismissPreflightIssue(issue.id, repos)
    setDismissed((prev) => new Set(prev).add(issue.id))
  }

  return (
    // Keep setup nudges narrow and muted; the styleguide reserves warning/error framing for actual problems.
    <div
      className={cn(
        'w-full space-y-1.5 rounded-lg border border-border bg-muted/40 p-3',
        signingIn ? 'max-w-lg' : 'max-w-xl'
      )}
    >
      {visibleIssues.map((issue) => (
        <div
          key={issue.id}
          className="flex items-start gap-3 rounded-md px-1 py-1.5 first:pt-0 last:pb-0"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-500/70" />
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-[13px] font-medium leading-snug text-foreground">{issue.title}</p>
            <p className="text-xs leading-snug text-muted-foreground">{issue.description}</p>
            {signingIn && !issue.fixUrl ? (
              <Suspense fallback={null}>
                <GitHubSignInTerminal />
              </Suspense>
            ) : (
              <button
                type="button"
                className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-primary underline-offset-4 hover:underline cursor-pointer"
                onClick={(event) =>
                  issue.fixUrl ? openAppHttpLink(issue.fixUrl, { event }) : setSigningIn(true)
                }
              >
                {issue.fixLabel}
                {issue.fixUrl ? <ExternalLink className="size-3" /> : null}
              </button>
            )}
          </div>
          {issue.dismissible && (
            <button
              className="-mr-1 -mt-0.5 shrink-0 rounded p-1 text-muted-foreground/70 transition-colors hover:bg-accent hover:text-foreground cursor-pointer"
              onClick={() => dismiss(issue)}
              aria-label={t('auto.components.Landing.preflightDismiss', 'Dismiss')}
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>
      ))}
    </div>
  )
}

export default function Landing(): React.JSX.Element {
  const t = useTranslate()
  const repos = useAppStoreKey('repos')
  const activeRepoId = useAppStoreKey('activeRepoId')
  const openModal = appStoreActions.openModal
  const projectScoped = isProjectWindow()
  const projectClaim = useCurrentWindowProjectClaim()

  const createActionLabel = t('components.newWorkspace.title', 'New workspace')
  // An untouched starter Home folder is not a real user project.
  const realRepos = useMemo(() => repos.filter((repo) => !isStarterProject(repo)), [repos])
  const hasProjects = realRepos.length > 0
  const hasGitHubProject = useMemo(() => hasGitHubBackedProject(repos), [repos])
  const showGitHubSupportFooter = realRepos.length === 0 || hasGitHubProject

  const scopedRepo = useMemo(
    () =>
      projectScoped && projectClaim ? (findProjectWindowRepo(repos, projectClaim) ?? null) : null,
    [projectClaim, projectScoped, repos]
  )
  const [pickedProjectId, setPickedProjectId] = useState<string | null | undefined>(undefined)
  const selectedProject = useMemo<Repo | null>(() => {
    if (projectScoped) {
      return scopedRepo
    }
    if (pickedProjectId === null) {
      return null
    }
    const targetId = pickedProjectId ?? activeRepoId
    return realRepos.find((repo) => repo.id === targetId) ?? null
  }, [activeRepoId, pickedProjectId, projectScoped, realRepos, scopedRepo])

  const [prompt, setPrompt] = useState('')
  const [launching, setLaunching] = useState(false)
  const launchingRef = useRef(false)
  const mountedRef = useMountedRef()

  const { agent, readyAgents, detecting, setAgent, refreshAllAgents } = useReadyAgents({
    wakeWslDistro: false,
    autoRefresh: true
  })

  const launchPrompt = useCallback(
    async (targetAgent: TuiAgent, taskText?: string): Promise<void> => {
      if (launchingRef.current) {
        return
      }
      launchingRef.current = true
      setLaunching(true)
      await runOnboardingPromptLaunch({
        targetAgent,
        selectedProject,
        taskText,
        onSuccess: () => {
          if (mountedRef.current) {
            setPrompt('')
          }
        },
        onFinally: () => {
          launchingRef.current = false
          if (mountedRef.current) {
            setLaunching(false)
          }
        }
      })
    },
    [mountedRef, selectedProject]
  )

  const freeStarter = useFreeStarterSetup({
    refreshAgents: refreshAllAgents,
    onReady: (readyAgent) => {
      setAgent(readyAgent)
      void launchPrompt(readyAgent, prompt.trim() || undefined)
    }
  })

  // Probe the active execution host, including remote runtimes.
  const { preflightIssues } = useLandingPreflightRuntime()
  const [starState, setStarState] = useLandingCerudenStarState()

  const handleCreateWorkspace = (): void => {
    if (projectScoped && openProjectWindowCreateComposer('unknown')) {
      return
    }
    openModal('new-workspace-composer', { telemetrySource: 'unknown' })
  }

  const handleConnectAgent = (): void => {
    appStoreActions.openSettingsTarget({ pane: 'accounts', repoId: null })
    appStoreActions.openSettingsPage()
  }

  const handleSubmit = (): void => {
    const trimmed = prompt.trim()
    if (!agent || !trimmed) {
      return
    }
    void launchPrompt(agent, trimmed)
  }

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-background">
      <div className="w-full max-w-xl px-6">
        <div className="flex flex-col items-center gap-5 py-8">
          <div className="flex flex-col items-center gap-3 text-center">
            <CerudenMark className="size-6 text-foreground/85" />
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {t('components.landing.heading', 'What should we work on?')}
            </h1>
          </div>

          {preflightIssues.length > 0 && <PreflightBanner issues={preflightIssues} repos={repos} />}

          <LandingPromptCard
            prompt={prompt}
            onPromptChange={setPrompt}
            onSubmit={handleSubmit}
            launching={launching}
            agent={agent}
            readyAgents={readyAgents}
            detecting={detecting}
            onSelectAgent={setAgent}
            projects={realRepos}
            selectedProject={selectedProject}
            onSelectProject={(repo) => setPickedProjectId(repo ? repo.id : null)}
            projectScoped={projectScoped}
            freeStarter={freeStarter}
            onConnectAgent={handleConnectAgent}
          />

          <div className="flex flex-wrap items-center justify-center gap-2">
            {!projectScoped ? (
              <Button variant="ghost-muted" size="sm" onClick={() => openModal('add-repo')}>
                <FolderPlus className="size-3.5" />
                {t('components.landing.addProjectFolder', 'Add a project folder')}
              </Button>
            ) : null}
            {hasProjects || projectScoped ? (
              <Button
                variant="ghost-muted"
                size="sm"
                onClick={handleCreateWorkspace}
                onPointerEnter={NewWorkspaceComposerModal.preload}
                onFocus={NewWorkspaceComposerModal.preload}
              >
                <GitBranchPlus className="size-3.5" />
                {createActionLabel}
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {showGitHubSupportFooter && (
        <div className="absolute right-0 bottom-6 left-0 flex justify-center">
          <GitHubStarButton hasRepos={hasProjects} state={starState} setState={setStarState} />
        </div>
      )}
    </div>
  )
}
