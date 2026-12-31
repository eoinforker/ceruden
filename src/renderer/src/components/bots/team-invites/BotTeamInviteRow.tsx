// Progressive-disclosure "Share invite link" row for a Bot's Settings › Sharing page.
// Makes zero RPC calls until opened and works without a Ceruden Cloud account.
import { useState } from 'react'
import { Link2 } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import type { Bot } from '../../../../../shared/bot-types'
import { SettingsInsetGroup, SettingsInsetRow } from '../settings-view/BotSettingsRows'
import { BotTeamInviteModal } from './BotTeamInviteModal'

export function BotTeamInviteRow({ bot }: { bot: Bot }): React.JSX.Element {
  const t = useTranslate()
  const [open, setOpen] = useState(false)
  return (
    <>
      <SettingsInsetGroup title={t('bots.teamInvites.groupTitle', 'Invite links')}>
        <SettingsInsetRow
          icon={<Link2 />}
          title={t('bots.teamInvites.shareInviteLink', 'Share invite link')}
          detail={t(
            'bots.teamInvites.rowDescription',
            'Invite teammates with Viewer, Chats, or Collaborator access — no account needed.'
          )}
          wrapDetail
          onOpen={() => setOpen(true)}
        />
      </SettingsInsetGroup>
      {open ? <BotTeamInviteModal bot={bot} onClose={() => setOpen(false)} /> : null}
    </>
  )
}
