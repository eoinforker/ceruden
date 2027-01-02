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

export function normalizeOnboardingProjectPath(rawPath: string): string {
  const win =
    /^[a-zA-Z]:[\\/]/.test(rawPath) ||
    rawPath.startsWith('\\\\') ||
    (typeof navigator !== 'undefined' && navigator.userAgent.includes('Windows'))
  const unified = win ? rawPath.replaceAll('\\', '/') : rawPath
  const trimmed = unified.length > 1 ? unified.replace(/\/+$/, '') : unified
  const normalized = win && /^[a-zA-Z]:$/.test(trimmed) ? `${trimmed}/` : trimmed
  return win ? normalized.toLowerCase() : normalized
}

function dedupeFoundProjects(
  foundProjects: readonly FoundProject[] | null,
  existingProjects: readonly Repo[]
): FoundProject[] {
  const seen = new Set(existingProjects.map((repo) => normalizeOnboardingProjectPath(repo.path)))
  return (foundProjects ?? [])
    .filter((project) => {
      const key = normalizeOnboardingProjectPath(project.path)
      if (seen.has(key)) {
        return false
      }
      seen.add(key)
      return true
    })
    .slice(0, 4)
}

export function OnboardingStepIndicator({
  step,
  disabled = false,
  onSelectStep
}: {
  step: 1 | 2 | 3
  disabled?: boolean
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
              disabled={disabled}
              onClick={() => onSelectStep(item.id)}
              aria-current={active ? 'step' : undefined}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer disabled:pointer-events-none disabled:opacity-50',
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
  const detectedToShow = dedupeFoundProjects(foundProjects, existingProjects)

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
        {[
          {
            key: 'open',
            onClick: onOpenFolder,
            icon: adding ? (
              <LoadingSpinner className="size-4" />
            ) : (
              <FolderPlus className="size-4" />
            ),
            iconTone: 'text-foreground',
            title: t('components.onboarding.guided.openFolderTitle', 'Open a folder'),
            detail: t(
              'components.onboarding.guided.openFolderDetail',
              'Works with both git repositories and plain project folders.'
            )
          },
          {
            key: 'clone',
            onClick: onAddOther,
            icon: <GitBranchPlus className="size-4" />,
            iconTone: 'text-muted-foreground group-hover:text-foreground',
            title: t(
              'components.onboarding.guided.cloneRepoTitle',
              'Clone from GitHub or create new'
            ),
            detail: t(
              'components.onboarding.guided.cloneRepoDetail',
              'Pull down a repository URL or start a fresh local workspace.'
            )
          }
        ].map((card) => (
          <button
            key={card.key}
            type="button"
            disabled={adding || busy}
            onClick={card.onClick}
            className="group flex w-full items-center gap-3 rounded-xl border border-border bg-card p-4 text-left shadow-xs transition-colors hover:border-muted-foreground/40 hover:bg-accent/40 disabled:opacity-50 cursor-pointer"
          >
            <span
              className={cn(
                'flex size-9 shrink-0 items-center justify-center rounded-lg border border-border bg-muted/60',
                card.iconTone
              )}
            >
              {card.icon}
            </span>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold text-card-foreground">{card.title}</div>
              <p className="text-xs text-muted-foreground">{card.detail}</p>
            </div>
            <ArrowRight className="size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </button>
        ))}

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

function ThemeSwatchPreview({ choice }: { choice: OnboardingThemeChoice }): React.JSX.Element {
  if (choice === 'system') {
    return (
      <div
        aria-hidden="true"
        className="grid h-14 w-full grid-cols-2 overflow-hidden rounded-lg border border-border"
      >
        <div className="flex items-end border-r border-border bg-[#ffffff] p-2">
          <span className="h-2 w-6 rounded-sm bg-[#0a6496]" />
        </div>
        <div className="flex items-end bg-[#0e1014] p-2">
          <span className="h-2 w-6 rounded-sm bg-[#38bdf8]" />
        </div>
      </div>
    )
  }
  const dark = choice === 'dark'
  const frame = dark ? 'border-[#262b35] bg-[#0e1014]' : 'border-[#e3dfd6] bg-[#ffffff]'
  const rail = dark ? 'border-white/10 bg-[#13161c]' : 'border-[#ece8df] bg-[#f3f1ec]'
  const accent = dark ? 'bg-[#38bdf8]' : 'bg-[#0a6496]'
  const muted = dark ? 'bg-white/15' : 'bg-[#16140f]/12'
  return (
    <div
      aria-hidden="true"
      className={cn('flex h-14 w-full overflow-hidden rounded-lg border', frame)}
    >
      <div className={cn('flex w-1/4 flex-col gap-1 border-r p-2', rail)}>
        <span className={cn('h-1.5 rounded-full opacity-80', accent)} />
        <span className={cn('h-1.5 w-2/3 rounded-full', muted)} />
      </div>
      <div className="flex flex-1 items-end gap-1.5 p-2">
        <span className={cn('h-2 w-8 rounded-sm', accent)} />
        <span className={cn('h-2 w-6 rounded-sm', muted)} />
      </div>
    </div>
  )
}

export function OnboardingLookStep(props: {
  themeChoice: OnboardingThemeChoice
  busy: boolean
  onSelectTheme: (choice: OnboardingThemeChoice) => void
  onBack: () => void
  onFinish: () => void
}): React.JSX.Element {
  const { themeChoice, busy, onSelectTheme, onBack, onFinish } = props
  const t = useTranslate()
  const options = [
    {
      id: 'dark' as const,
      label: t('components.onboarding.guided.themeDark', 'Charcoal Night'),
      detail: t(
        'components.onboarding.guided.themeDarkDetail',
        'Crisp dark canvas with Cerulean accents'
      ),
      icon: Moon
    },
    {
      id: 'light' as const,
      label: t('components.onboarding.guided.themeLight', 'Sunlit Daylight'),
      detail: t(
        'components.onboarding.guided.themeLightDetail',
        'Warm paper canvas for bright rooms'
      ),
      icon: Sun
    },
    {
      id: 'system' as const,
      label: t('components.onboarding.guided.themeSystem', 'Match System'),
      detail: t(
        'components.onboarding.guided.themeSystemDetail',
        'Follows your system light and dark mode'
      ),
      icon: Monitor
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
              <ThemeSwatchPreview choice={option.id} />
              <div className="space-y-0.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Icon className="size-3.5" />
                  <span>{option.label}</span>
                </div>
                <p className="text-2xs leading-snug text-muted-foreground">{option.detail}</p>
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
