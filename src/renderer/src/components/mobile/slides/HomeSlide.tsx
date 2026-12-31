import type { ReactNode } from 'react'
import {
  ChevronRight,
  CircleGauge,
  Ellipsis,
  Inbox,
  ListTodo,
  MessageSquare,
  Plus,
  Search,
  Settings,
  Smile
} from 'lucide-react'
import { DressedBotMascotTile } from '@/components/bots/BotMascotBitmapTile'
import { BOT_AVATAR_COLORS } from '../../../../../shared/bots/bot-avatar-color'
import type { BotMascotId } from '../../../../../shared/bot-avatar'
import { cn } from '../../../lib/class-names'
import { useTranslate } from '@/i18n/use-translate'

/** The phone app's Feed page, drawn in its Night theme. */
export function HomeSlide({ tapping }: { tapping: boolean }): React.JSX.Element {
  const t = useTranslate()
  const computer = t('auto.components.mobile.slides.HomeSlide.19c212e25e', 'MacBook Pro')
  return (
    <div className="mp-device-screen">
      <div className="mp-app-topbar">
        <span className="mp-app-title">{t('mobile.preview.feed', 'Feed')}</span>
        <span className="mp-icon-button">
          <Settings />
        </span>
      </div>

      <div className="mp-scroll-region">
        <div className="mp-home-heading is-first">
          {t('mobile.preview.bots', 'Bots')} <span className="mp-home-count">2</span>
        </div>
        <div className="mp-home-group">
          <BotRow
            mascot="A1"
            color={BOT_AVATAR_COLORS[0]}
            name={t('mobile.preview.botReleaseNotes', 'Release notes')}
            message={t('mobile.preview.botReleaseNotesLine', 'Friday’s notes are ready to read.')}
            time={t('auto.components.mobile.slides.HomeSlide.0c14dac908', '2m')}
          />
          <BotRow
            className="is-tall-only"
            mascot="H1"
            color={BOT_AVATAR_COLORS[3]}
            name={t('mobile.preview.botReviewer', 'Reviewer')}
            message={t('mobile.preview.botReviewerLine', 'Two pull requests need a look.')}
            time={t('mobile.preview.time18m', '18m')}
          />
        </div>

        <div className="mp-home-heading">{t('mobile.preview.active', 'Active')}</div>
        <div className="mp-home-group">
          <HomeRow
            leading={<span className="mp-status-dot is-amber" />}
            title="fix-auth-redirect"
            subtitle={
              <span className="is-waiting">
                {t('mobile.preview.waitingForYou', 'Waiting for you')}
              </span>
            }
            trailing={t('auto.components.mobile.slides.HomeSlide.0c14dac908', '2m')}
          />
        </div>

        <div className="mp-home-heading">{t('mobile.preview.computers', 'Computers')}</div>
        <div className="mp-home-group">
          {/* The carousel's next slide is this computer's page, so the tap lands here. */}
          <HomeRow
            className={tapping ? 'is-tapping' : undefined}
            leading={<span className="mp-status-dot is-ready" />}
            title={computer}
            subtitle={t('mobile.preview.computerSummary', '4 workspaces · macOS')}
          />
          <div className="mp-home-action-row is-tall-only">
            <Plus />
            {t('mobile.preview.pairComputer', 'Pair a computer')}
          </div>
        </div>

        <div className="mp-home-group is-tall-only is-spaced">
          <HomeRow
            leading={<ListTodo />}
            title={t('auto.components.mobile.slides.HomeSlide.a4c3f7b7aa', 'Tasks')}
          />
        </div>
      </div>

      <div className="mp-search-row">
        <span className="mp-search-pill">
          <Search />
          {t('mobile.preview.searchOrStart', 'Search or start new')}
        </span>
        <span className="mp-round-action">
          <Plus />
        </span>
      </div>
      <div className="mp-tab-bar">
        <TabItem active icon={<Inbox />} label={t('mobile.preview.feed', 'Feed')} />
        <TabItem icon={<Smile />} label={t('mobile.preview.bots', 'Bots')} />
        <TabItem icon={<MessageSquare />} label={t('mobile.preview.sessions', 'Sessions')} />
        <TabItem icon={<CircleGauge />} label={t('mobile.preview.usage', 'Usage')} />
        <TabItem icon={<Ellipsis />} label={t('mobile.preview.more', 'More')} />
      </div>
    </div>
  )
}

function HomeRow({
  className,
  leading,
  title,
  subtitle,
  trailing
}: {
  className?: string
  leading: ReactNode
  title: string
  subtitle?: ReactNode
  trailing?: string
}): React.JSX.Element {
  return (
    <div className={cn('mp-home-row', className)}>
      <div className="mp-home-status">{leading}</div>
      <div className="mp-home-text">
        <div className="mp-home-title">{title}</div>
        {subtitle ? <div className="mp-home-subtitle">{subtitle}</div> : null}
      </div>
      <div className="mp-home-trailing">
        {trailing}
        <ChevronRight />
      </div>
    </div>
  )
}

function BotRow({
  className,
  mascot,
  color,
  name,
  message,
  time
}: {
  className?: string
  mascot: BotMascotId
  color: string
  name: string
  message: string
  time: string
}): React.JSX.Element {
  return (
    <div className={cn('mp-home-row is-bot', className)}>
      <DressedBotMascotTile id={mascot} color={color} className="mp-bot-tile" />
      <div className="mp-home-text">
        <div className="mp-home-title">{name}</div>
        <div className="mp-home-subtitle">{message}</div>
      </div>
      <div className="mp-home-trailing">{time}</div>
    </div>
  )
}

function TabItem({
  icon,
  label,
  active = false
}: {
  icon: ReactNode
  label: string
  active?: boolean
}): React.JSX.Element {
  return (
    <span className={cn('mp-tab-item', active && 'is-active')}>
      {icon}
      <span>{label}</span>
    </span>
  )
}
