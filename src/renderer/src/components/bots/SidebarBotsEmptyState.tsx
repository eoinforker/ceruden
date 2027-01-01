import type { JSX } from 'react'
import { Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ContextMenu, ContextMenuTrigger } from '@/components/ui/context-menu'
import { HideSidebarMenu } from '@/components/sidebar/chrome/sidebar-nav-controls'
import { isWebClientLocation } from '@/app-shell/platform/web-client-location'
import { isStarterProject } from '@/lib/agent-session/launch/thread-place'
import { useTranslate } from '@/i18n/use-translate'
import type { BotMascotId } from '../../../../shared/bot-avatar'
import { BotMascotBitmapTile } from './BotMascotBitmapTile'
import { appStoreActions } from '@/store/actions'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useSidebarBotsCardPitch } from './sidebar-bots-card-pitch'

// Three faces hint at a team of bots, the intro's fleet story in miniature.
const FACES: readonly BotMascotId[] = ['A1', 'E1', 'M1']

function wrapWithHideMenu(node: JSX.Element, canSkip: boolean, onSkip: () => void): JSX.Element {
  if (!canSkip) {
    return node
  }
  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>{node}</ContextMenuTrigger>
      <HideSidebarMenu onHide={onSkip} />
    </ContextMenu>
  )
}

function SidebarBotsPromoCard({
  onNewBot,
  canSkip,
  onSkip,
  quiet
}: {
  onNewBot: () => void
  canSkip: boolean
  onSkip: () => void
  quiet: JSX.Element
}): JSX.Element {
  const t = useTranslate()
  const pitch = useSidebarBotsCardPitch()
  if (!pitch) {
    return wrapWithHideMenu(quiet, canSkip, onSkip)
  }
  return wrapWithHideMenu(
    <div className="mx-2 rounded-[10px] bg-(--bots-onboarding-card) p-3 shadow-xs ring-1 ring-foreground/[0.08] ring-inset [--bots-onboarding-card:var(--background)] dark:shadow-none dark:ring-foreground/10 dark:[--bots-onboarding-card:color-mix(in_srgb,var(--foreground)_7%,var(--sidebar))]">
      {/* The title wraps beside the faces, and drops below them before it would split a word. */}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
        <span className="flex shrink-0 -space-x-1" aria-hidden="true">
          {FACES.map((id) => (
            <BotMascotBitmapTile
              key={id}
              id={id}
              color={null}
              className="size-5 rounded-[5px] ring-2 ring-(--bots-onboarding-card)"
            />
          ))}
        </span>
        <div className="max-w-full grow basis-16 text-[13px] leading-tight font-semibold break-words text-foreground">
          {t('bots.section.emptyCardTitle', 'Your AI teammate')}
        </div>
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <Button type="button" size="xs" onClick={onNewBot}>
          <Plus />
          {t('bots.section.newBot', 'New bot')}
        </Button>
        {canSkip ? (
          <Button type="button" size="xs" variant="ghost-muted" onClick={onSkip}>
            {t('bots.section.emptySkip', 'Skip')}
          </Button>
        ) : null}
      </div>
    </div>,
    canSkip,
    onSkip
  )
}

/**
 * The Bots section before the first bot: a raised card to make one once the user has a project, or a quiet New bot row before then.
 * Skip (or right-click › Hide) turns bots off, the same switch as Settings › Bots › Enable bots, so turning that on brings the section back.
 * A web client has no Bots settings page to turn them back on, so it offers no Skip; the header folds it away.
 */
export function SidebarBotsEmptyState({ onNewBot }: { onNewBot: () => void }): JSX.Element {
  const t = useTranslate()
  const updateSettings = appStoreActions.updateSettings
  const hasRealProjects = useAppStoreKey('repos', (repos) =>
    repos.some((repo) => !isStarterProject(repo))
  )
  const canSkip = !isWebClientLocation()
  const skipBots = (): void => {
    void updateSettings({ botsEnabled: false })
  }

  const quiet = (
    <div className="px-2">
      <Button type="button" size="xs" variant="ghost-muted" onClick={onNewBot}>
        <Plus />
        {t('bots.section.newBot', 'New bot')}
      </Button>
    </div>
  )

  if (hasRealProjects) {
    return (
      <SidebarBotsPromoCard onNewBot={onNewBot} canSkip={canSkip} onSkip={skipBots} quiet={quiet} />
    )
  }

  return wrapWithHideMenu(quiet, canSkip, skipBots)
}
