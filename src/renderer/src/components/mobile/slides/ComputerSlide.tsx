import {
  ChevronDown,
  ChevronLeft,
  Ellipsis,
  Folder,
  Moon,
  Plus,
  Search,
  SlidersHorizontal
} from 'lucide-react'
import { cn } from '../../../lib/class-names'
import { useTranslate } from '@/i18n/use-translate'

type WorkspaceState = 'working' | 'waiting' | 'done' | 'asleep'
type MockWorkspace = { name: string; state: WorkspaceState; note?: string }

/** One computer's page in the phone app: its projects and their workspaces. */
export function ComputerSlide({ tapping }: { tapping: boolean }): React.JSX.Element {
  const t = useTranslate()
  const waiting = t('mobile.preview.waitingForYou', 'Waiting for you')
  const working = t('auto.components.mobile.slides.HomeSlide.609517273b', 'Working')
  const done = t('mobile.preview.done', 'Done')
  return (
    <div className="mp-device-screen">
      <div className="mp-page-topbar">
        <ChevronLeft />
        <div className="mp-page-heading">
          <div className="mp-page-title">
            {t('auto.components.mobile.slides.HomeSlide.19c212e25e', 'MacBook Pro')}
          </div>
          <div className="mp-page-subtitle">
            <span className="mp-status-dot is-ready" />
            {t('mobile.preview.macos', 'macOS')}
          </div>
        </div>
        <Ellipsis />
      </div>

      <div className="mp-scroll-region is-page">
        <ProjectSection
          name="shop-app"
          tapping={tapping}
          workspaces={[
            { name: 'fix-auth-redirect', state: 'waiting', note: waiting },
            { name: 'checkout-copy', state: 'working', note: working }
          ]}
        />
        <ProjectSection
          name="orbit-api"
          workspaces={[{ name: 'faster-search', state: 'done', note: done }]}
        />
        <ProjectSection name="field-notes" workspaces={[{ name: 'main', state: 'asleep' }]} />
      </div>

      <div className="mp-search-row is-last">
        <span className="mp-round-action">
          <SlidersHorizontal />
        </span>
        <span className="mp-search-pill">
          <Search />
          {t('mobile.preview.search', 'Search')}
        </span>
        <span className="mp-round-action is-primary">
          <Plus />
        </span>
      </div>
    </div>
  )
}

function ProjectSection({
  name,
  workspaces,
  tapping = false
}: {
  name: string
  workspaces: readonly MockWorkspace[]
  tapping?: boolean
}): React.JSX.Element {
  return (
    <div className="mp-project">
      <div className="mp-project-heading">
        <Folder />
        <span>{name}</span>
        <span className="mp-home-count">{workspaces.length}</span>
        <ChevronDown className="mp-project-chevron" />
      </div>
      {workspaces.map((workspace, index) => (
        <div
          key={workspace.name}
          className={cn('mp-workspace-row', tapping && index === 0 && 'is-tapping')}
        >
          <span className="mp-workspace-status">
            <WorkspaceStatus state={workspace.state} />
          </span>
          <span className="mp-workspace-name">{workspace.name}</span>
          {workspace.note ? (
            <span
              className={cn(
                'mp-workspace-note',
                workspace.state === 'waiting' && 'is-waiting',
                workspace.state === 'done' && 'is-done'
              )}
            >
              {workspace.note}
            </span>
          ) : null}
        </div>
      ))}
    </div>
  )
}

function WorkspaceStatus({ state }: { state: WorkspaceState }): React.JSX.Element {
  if (state === 'working') {
    return <span className="mp-spinner" />
  }
  if (state === 'asleep') {
    return <Moon />
  }
  return <span className={cn('mp-status-dot', state === 'waiting' ? 'is-amber' : 'is-ready')} />
}
