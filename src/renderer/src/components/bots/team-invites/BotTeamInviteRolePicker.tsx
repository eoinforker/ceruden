// Role, expiry, and single-use selector controls for creating an account-free team invite link.
import { Eye, MessageSquare, Users } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { useTranslate } from '@/i18n/use-translate'
import { cn } from '@/lib/class-names'
import {
  TEAM_INVITE_EXPIRY_PRESETS,
  TEAM_INVITE_MAX_LABEL_LENGTH,
  type TeamInviteExpiryPreset,
  type TeamInviteRole
} from '../../../../../shared/bots/team-invites'

export function BotTeamInviteRolePicker({
  role,
  onRoleChange,
  expiryPreset,
  onExpiryPresetChange,
  singleUse,
  onSingleUseChange,
  label,
  onLabelChange,
  disabled = false
}: {
  role: TeamInviteRole
  onRoleChange: (role: TeamInviteRole) => void
  expiryPreset: TeamInviteExpiryPreset
  onExpiryPresetChange: (preset: TeamInviteExpiryPreset) => void
  singleUse: boolean
  onSingleUseChange: (singleUse: boolean) => void
  label: string
  onLabelChange: (label: string) => void
  disabled?: boolean
}): React.JSX.Element {
  const t = useTranslate()
  const roles: readonly {
    value: TeamInviteRole
    title: string
    description: string
    icon: React.JSX.Element
  }[] = [
    {
      value: 'viewer',
      title: t('bots.teamInvites.role.viewer', 'Viewer'),
      description: t(
        'bots.teamInvites.role.viewerDesc',
        'Read-only access to chats, diffs, files, previews, and terminals.'
      ),
      icon: <Eye className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    },
    {
      value: 'chats',
      title: t('bots.teamInvites.role.chats', 'Chats'),
      description: t(
        'bots.teamInvites.role.chatsDesc',
        'Chat with this agent in an isolated tab list. Cannot mutate host workspaces.'
      ),
      icon: <MessageSquare className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    },
    {
      value: 'collaborator',
      title: t('bots.teamInvites.role.collaborator', 'Collaborator'),
      description: t(
        'bots.teamInvites.role.collaboratorDesc',
        'Full workspace access with own Home tabs, shared worktrees, and approval gates.'
      ),
      icon: <Users className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    }
  ]

  const expiryLabels: Record<TeamInviteExpiryPreset, string> = {
    '1h': t('bots.teamInvites.expiry.1h', '1 hour'),
    '24h': t('bots.teamInvites.expiry.24h', '24 hours'),
    '7d': t('bots.teamInvites.expiry.7d', '7 days')
  }

  return (
    <div className="flex flex-col gap-3.5">
      <div
        className="flex flex-col gap-1.5"
        role="radiogroup"
        aria-label={t('bots.teamInvites.accessRole', 'Access role')}
      >
        <Label variant="dialog-muted">{t('bots.teamInvites.accessRole', 'Access role')}</Label>
        <div className="grid gap-1.5">
          {roles.map((item) => {
            const selected = role === item.value
            return (
              <button
                key={item.value}
                type="button"
                role="radio"
                aria-checked={selected}
                disabled={disabled}
                onClick={() => onRoleChange(item.value)}
                className={cn(
                  'flex items-start gap-2.5 rounded-md border px-3 py-2 text-left transition-colors',
                  selected
                    ? 'border-foreground/40 bg-accent/60 text-foreground'
                    : 'border-border bg-background text-foreground hover:bg-accent/30'
                )}
              >
                <span className="mt-0.5">{item.icon}</span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[13px] font-medium leading-4">{item.title}</span>
                  <span className="mt-0.5 block text-xs leading-4 text-muted-foreground">
                    {item.description}
                  </span>
                </span>
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Label variant="dialog-muted">{t('bots.teamInvites.expiresIn', 'Expires in')}</Label>
          <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5">
            {TEAM_INVITE_EXPIRY_PRESETS.map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={disabled}
                aria-pressed={expiryPreset === preset}
                onClick={() => onExpiryPresetChange(preset)}
                className={cn(
                  'rounded px-2.5 py-1 text-xs font-medium transition-colors',
                  expiryPreset === preset
                    ? 'bg-background text-foreground shadow-xs'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {expiryLabels[preset]}
              </button>
            ))}
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-foreground">
          <Switch
            checked={singleUse}
            disabled={disabled}
            onCheckedChange={onSingleUseChange}
            aria-label={t('bots.teamInvites.singleUse', 'Single-use link')}
          />
          <span>{t('bots.teamInvites.singleUse', 'Single-use link')}</span>
        </label>
      </div>

      <div className="flex flex-col gap-1">
        <Label htmlFor="team-invite-label" variant="dialog-muted">
          {t('bots.teamInvites.labelOptional', 'Note (optional)')}
        </Label>
        <Input
          id="team-invite-label"
          value={label}
          disabled={disabled}
          maxLength={TEAM_INVITE_MAX_LABEL_LENGTH}
          onChange={(event) => onLabelChange(event.target.value)}
          placeholder={t('bots.teamInvites.labelPlaceholder', 'e.g. Design review')}
          className="h-8"
        />
      </div>
    </div>
  )
}
