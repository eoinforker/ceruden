// Active invite links and joined members list with 1-click revocation.
import { Link2, Trash2, User } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { uiDateTimeFormat } from '@/i18n/ui-intl-formatters'
import { useIntlLocale, useTranslate } from '@/i18n/use-translate'
import type {
  TeamInviteMemberSummary,
  TeamInviteRole,
  TeamInviteSummary
} from '../../../../../shared/bots/team-invites'

const SHORT_DATE_TIME: Intl.DateTimeFormatOptions = {
  month: 'short',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit'
}

export function roleBadgeLabel(role: TeamInviteRole, t: ReturnType<typeof useTranslate>): string {
  if (role === 'viewer') {
    return t('bots.teamInvites.role.viewer', 'Viewer')
  }
  if (role === 'chats') {
    return t('bots.teamInvites.role.chats', 'Chats')
  }
  return t('bots.teamInvites.role.collaborator', 'Collaborator')
}

export function BotTeamInviteActiveLists({
  invites,
  members,
  busyId,
  onRevokeInvite,
  onRevokeMember
}: {
  invites: readonly TeamInviteSummary[]
  members: readonly TeamInviteMemberSummary[]
  busyId: string | null
  onRevokeInvite: (inviteId: string) => void
  onRevokeMember: (memberId: string) => void
}): React.JSX.Element | null {
  const t = useTranslate()
  const locale = useIntlLocale()
  const activeInvites = invites.filter((invite) => invite.status === 'active')
  const activeMembers = members.filter((member) => member.revokedAt === null)

  if (activeInvites.length === 0 && activeMembers.length === 0) {
    return null
  }

  const formatTime = (timestamp: number): string =>
    uiDateTimeFormat(SHORT_DATE_TIME, locale).format(new Date(timestamp))

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-3">
      {activeInvites.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <div className="text-xs font-medium text-muted-foreground">
            {t('bots.teamInvites.activeLinks', 'Active invite links')}
          </div>
          <div className="flex flex-col divide-y divide-border rounded-md border border-border">
            {activeInvites.map((invite) => {
              const uses =
                invite.maxUses === null
                  ? t('bots.teamInvites.usesUnlimited', '{{count}} used', {
                      count: invite.useCount
                    })
                  : t('bots.teamInvites.usesCapped', '{{count}} / {{max}} used', {
                      count: invite.useCount,
                      max: invite.maxUses
                    })
              return (
                <div
                  key={invite.inviteId}
                  className="flex items-center gap-2.5 px-2.5 py-2 text-xs"
                >
                  <Link2 className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-medium text-foreground">
                        {invite.label || roleBadgeLabel(invite.role, t)}
                      </span>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                        {roleBadgeLabel(invite.role, t)}
                      </span>
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      {uses} ·{' '}
                      {t('bots.teamInvites.expiresAt', 'Expires {{time}}', {
                        time: formatTime(invite.expiresAt)
                      })}
                    </div>
                  </div>
                  <Button
                    type="button"
                    variant="ghost-destructive"
                    size="xs"
                    disabled={busyId === invite.inviteId}
                    onClick={() => onRevokeInvite(invite.inviteId)}
                  >
                    <Trash2 className="size-3.5" aria-hidden />
                    {t('bots.teamInvites.revoke', 'Revoke')}
                  </Button>
                </div>
              )
            })}
          </div>
        </div>
      ) : null}

      {activeMembers.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <div className="text-xs font-medium text-muted-foreground">
            {t('bots.teamInvites.joinedMembers', 'Joined teammates')}
          </div>
          <div className="flex flex-col divide-y divide-border rounded-md border border-border">
            {activeMembers.map((member) => (
              <div key={member.memberId} className="flex items-center gap-2.5 px-2.5 py-2 text-xs">
                <User className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate font-medium text-foreground">
                      {member.displayName}
                    </span>
                    <span className="rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                      {roleBadgeLabel(member.role, t)}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground">
                    {t('bots.teamInvites.joinedAt', 'Joined {{time}}', {
                      time: formatTime(member.joinedAt)
                    })}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="ghost-destructive"
                  size="xs"
                  disabled={busyId === member.memberId}
                  onClick={() => onRevokeMember(member.memberId)}
                >
                  <Trash2 className="size-3.5" aria-hidden />
                  {t('bots.teamInvites.revoke', 'Revoke')}
                </Button>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  )
}
