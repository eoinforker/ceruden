// Subtle floating role badge shown in the browser/remote joined view for team-invite sessions.
import { Eye, MessageSquare, Users } from 'lucide-react'
import { useTranslate } from '@/i18n/use-translate'
import { useWebTeamInviteSession } from './web-team-invite-session'

export function WebTeamInviteRoleBanner(): React.JSX.Element | null {
  const t = useTranslate()
  const session = useWebTeamInviteSession()
  if (!session) {
    return null
  }

  const label =
    session.role === 'viewer'
      ? t('web.teamInvite.badge.viewing', 'Viewing')
      : session.role === 'chats'
        ? t('web.teamInvite.badge.chats', 'Chats')
        : t('web.teamInvite.badge.collaborator', 'Collaborator')

  const description =
    session.role === 'viewer'
      ? t(
          'web.teamInvite.badge.viewingHint',
          'Read-only access — messaging, approvals, and edits are disabled.'
        )
      : session.role === 'chats'
        ? t('web.teamInvite.badge.chatsHint', 'Chat access only — host workspaces are isolated.')
        : t(
            'web.teamInvite.badge.collaboratorHint',
            'Collaborator access with isolated tabs and approval gates.'
          )

  const icon =
    session.role === 'viewer' ? (
      <Eye className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
    ) : session.role === 'chats' ? (
      <MessageSquare className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
    ) : (
      <Users className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
    )

  return (
    <div
      role="status"
      aria-label={description}
      title={description}
      data-team-invite-role={session.role}
      className="fixed bottom-3 left-3 z-50 inline-flex items-center gap-1.5 rounded-full border border-border bg-card/95 px-2.5 py-1 text-xs font-medium text-foreground shadow-sm backdrop-blur-xs"
    >
      {icon}
      <span>{label}</span>
      {session.botName ? (
        <span className="max-w-[160px] truncate text-muted-foreground">· {session.botName}</span>
      ) : null}
    </div>
  )
}
