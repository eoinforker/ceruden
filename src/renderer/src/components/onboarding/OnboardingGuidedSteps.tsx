import {
  ArrowRight,
  Check,
  Folder,
  FolderPlus,
  GitBranchPlus,
  Monitor,
  Moon,
  Sun
} from 'lucide-react'
import { Button } from '@/components/ui/button'
import { LoadingSpinner } from '@/components/ui/LoadingSpinner'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import type { FoundProject } from './found-projects'
import type { Repo } from '../../../../shared/repository/repo-types'

export type OnboardingThemeChoice = 'dark' | 'light' | 'system'

export function OnboardingStepIndicator({
  step,
  onSelectStep
}: {
  step: 1 | 2 | 3
  onSelectStep: (next: 1 | 2 | 3) => void
}): React.JSX.Element {
  const t = useTranslate()
  const steps: readonly { id: 1 | 2 | 3; label: string }[] = [
    { id: 1, label: t('components.onboarding.guided.stepConnectAi', 'Connect AI') },
    { id: 2, label: t('components.onboarding.guided.stepOpenProject', 'Project') },
    { id: 3, label: t('components.onboarding.guided.stepPickLook', 'Appearance') }
  ]

  return (
    <nav
      aria-label={t('components.onboarding.guided.stepsAria', 'Setup steps')}
      className="flex items-center justify-center gap-2"
    >
      {steps.map((item, idx) => {
        const active = item.id === step
        const done = item.id < step
        return (
          <div key={item.id} className="flex items-center gap-2">
            {idx > 0 ? <span className="h-px w-5 bg-border" aria-hidden="true" /> : null}
            <button
              type="button"
              onClick={() => onSelectStep(item.id)}
              aria-current={active ? 'step' : undefined}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer',
                active
                  ? 'bg-foreground text-background'
                  : done
                    ? 'bg-muted text-foreground hover:bg-accent'
                    : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {done ? <Check className="size-3" /> : <span>{item.id}</span>}
              <span>{item.label}</span>
            </button>
          </div>
        )
      })}
    </nav>
  )
}

export function OnboardingProjectStep({
  foundProjects,
  existingProjects,
  selectedProject,
  adding,
  busy,
  onPickFound,
  onPickExisting,
  onOpenFolder,
  onAddOther,
  onBack,
  onNext
}: {
  foundProjects: readonly FoundProject[] | null
  existingProjects: readonly Repo[]
  selectedProject: Repo | null
  adding: boolean
  busy: boolean
  onPickFound: (project: FoundProject) => void
  onPickExisting: (repo: Repo) => void
  onOpenFolder: () => void
  onAddOther: () => void
  onBack: () => void
  onNext: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const detectedToShow = (foundProjects ?? []).slice(0, 4)

  return (
    <div className="flex flex-col gap-5">
      <div className="space-y-1.5 text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          {t('components.onboarding.guided.projectTitle', 'Pick a folder to work in')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t(
            'components.onboarding.guided.projectSubtitle',
            'Choose any git repo or plain folder on your computer, or skip to start a quick chat.'
          )}
        </p>
      </div>

      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          disabled={adding || busy}
          onClick={onOpenFolder}
          className="group flex w-full items-center gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-xs transition-colors hover:border-muted-foreground/40 hover:bg-accent/40 disabled:opacity-50 cursor-pointer"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/60 text-foreground">
            {adding ? <LoadingSpinner className="size-4" /> : <FolderPlus className="size-4" />}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-card-foreground">
              {t('components.onboarding.guided.openFolderTitle', 'Open a folder')}
            </div>
            <p className="text-xs text-muted-foreground">
              {t(
                'components.onboarding.guided.openFolderDetail',
                'Works with both git repositories and plain project folders.'
              )}
            </p>
          </div>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </button>

        <button
          type="button"
          disabled={adding || busy}
          onClick={onAddOther}
          className="group flex w-full items-center gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-xs transition-colors hover:border-muted-foreground/40 hover:bg-accent/40 disabled:opacity-50 cursor-pointer"
        >
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/60 text-muted-foreground group-hover:text-foreground">
            <GitBranchPlus className="size-4" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold text-card-foreground">
              {t('components.onboarding.guided.cloneRepoTitle', 'Clone from GitHub or create new')}
            </div>
            <p className="text-xs text-muted-foreground">
              {t(
                'components.onboarding.guided.cloneRepoDetail',
                'Pull down a repository URL or start a fresh local workspace.'
              )}
            </p>
          </div>
          <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
        </button>

        {existingProjects.length > 0 ? (
          <div className="space-y-1.5 pt-1">
            <p className="px-1 text-xs font-medium text-muted-foreground">
              {t('components.onboarding.guided.addedProjects', 'Ready in Ceruden')}
            </p>
            <div className="grid gap-1.5">
              {existingProjects.slice(0, 4).map((repo) => {
                const isSelected = selectedProject?.id === repo.id
                return (
                  <button
                    key={repo.id}
                    type="button"
                    onClick={() => onPickExisting(repo)}
                    className={cn(
                      'flex items-center gap-2.5 rounded-lg border px-3 py-2 text-left text-xs transition-colors cursor-pointer',
                      isSelected
                        ? 'border-ring bg-accent/60 text-foreground'
                        : 'border-border bg-card text-card-foreground hover:bg-accent/40'
                    )}
                  >
                    <Folder className="size-3.5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 flex-1 truncate font-medium">{repo.displayName}</span>
                    {isSelected ? <Check className="size-3.5 shrink-0 text-foreground" /> : null}
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}

        {detectedToShow.length > 0 ? (
          <div className="space-y-1.5 pt-1">
            <p className="px-1 text-xs font-medium text-muted-foreground">
              {t(
                'components.onboarding.guided.recentOnMac',
                'Recent folders found on this computer'
              )}
            </p>
            <div className="grid gap-1.5">
              {detectedToShow.map((project) => (
                <button
                  key={project.path}
                  type="button"
                  disabled={adding || busy}
                  onClick={() => onPickFound(project)}
                  className="flex items-center gap-2.5 rounded-lg border border-border bg-card px-3 py-2 text-left text-xs text-card-foreground transition-colors hover:bg-accent/40 disabled:opacity-50 cursor-pointer"
                >
                  <Folder className="size-3.5 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate font-medium">{project.name}</span>
                  <span className="max-w-[180px] truncate text-muted-foreground">
                    {project.path}
                  </span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className="flex items-center justify-between pt-2">
        <Button type="button" variant="ghost-muted" size="sm" disabled={busy} onClick={onBack}>
          {t('components.onboarding.guided.back', 'Back')}
        </Button>
        <div className="flex items-center gap-2">
          <Button type="button" variant="ghost-muted" size="sm" disabled={busy} onClick={onNext}>
            {t('components.onboarding.guided.skipProject', 'Just chat for now')}
          </Button>
          {selectedProject ? (
            <Button type="button" size="sm" disabled={busy} onClick={onNext}>
              {t('components.onboarding.guided.continue', 'Continue')}
              <ArrowRight className="size-3.5" />
            </Button>
          ) : null}
        </div>
      </div>
    </div>
  )
}

export function OnboardingLookStep({
  themeChoice,
  busy,
  onSelectTheme,
  onBack,
  onFinish
}: {
  themeChoice: OnboardingThemeChoice
  busy: boolean
  onSelectTheme: (choice: OnboardingThemeChoice) => void
  onBack: () => void
  onFinish: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const options: readonly {
    id: OnboardingThemeChoice
    label: string
    detail: string
    icon: typeof Moon
    swatch: string
  }[] = [
    {
      id: 'dark',
      label: t('components.onboarding.guided.themeDark', 'Charcoal Night'),
      detail: t(
        'components.onboarding.guided.themeDarkDetail',
        'Crisp dark canvas with Cerulean accents'
      ),
      icon: Moon,
      swatch: 'bg-[#0f1115] border-[#262b35]'
    },
    {
      id: 'light',
      label: t('components.onboarding.guided.themeLight', 'Sunlit Daylight'),
      detail: t(
        'components.onboarding.guided.themeLightDetail',
        'Warm paper canvas for bright rooms'
      ),
      icon: Sun,
      swatch: 'bg-[#f6f3ec] border-[#dfd8ca]'
    },
    {
      id: 'system',
      label: t('components.onboarding.guided.themeSystem', 'Match System'),
      detail: t(
        'components.onboarding.guided.themeSystemDetail',
        'Follows macOS light and dark mode'
      ),
      icon: Monitor,
      swatch: 'bg-gradient-to-r from-[#f6f3ec] via-[#f6f3ec] to-[#0f1115] border-border'
    }
  ]

  return (
    <div className="flex flex-col gap-5">
      <div className="space-y-1.5 text-center">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          {t('components.onboarding.guided.lookTitle', 'Choose your look')}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t(
            'components.onboarding.guided.lookSubtitle',
            'You can switch themes or add community themes anytime from the bottom bar or Settings.'
          )}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        {options.map((option) => {
          const Icon = option.icon
          const selected = themeChoice === option.id
          return (
            <button
              key={option.id}
              type="button"
              onClick={() => onSelectTheme(option.id)}
              aria-pressed={selected}
              className={cn(
                'flex flex-col items-start gap-2.5 rounded-xl border p-3.5 text-left transition-colors cursor-pointer',
                selected
                  ? 'border-ring bg-accent/50 ring-2 ring-ring/30'
                  : 'border-border bg-card hover:border-muted-foreground/40 hover:bg-accent/30'
              )}
            >
              <div className={cn('h-14 w-full rounded-lg border', option.swatch)} />
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Icon className="size-3.5" />
                  <span>{option.label}</span>
                </div>
                <p className="text-[11px] leading-snug text-muted-foreground">{option.detail}</p>
              </div>
            </button>
          )
        })}
      </div>

      <div className="flex items-center justify-between pt-2">
        <Button type="button" variant="ghost-muted" size="sm" disabled={busy} onClick={onBack}>
          {t('components.onboarding.guided.back', 'Back')}
        </Button>
        <Button type="button" size="sm" disabled={busy} onClick={onFinish}>
          {t('components.onboarding.guided.startWorking', 'Start working')}
          <ArrowRight className="size-3.5" />
        </Button>
      </div>
    </div>
  )
}
