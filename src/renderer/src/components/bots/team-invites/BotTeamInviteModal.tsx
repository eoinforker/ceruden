// Modal for creating, copying, and revoking account-free role-based team invite links.
import { useEffect, useState } from 'react'
import { Check, Copy, Link2, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { useTranslate } from '@/i18n/use-translate'
import { copyLinkText } from '@/lib/clipboard/copy-link-text'
import type { Bot } from '../../../../../shared/bot-types'
import type {
  TeamInviteCreateResult,
  TeamInviteExpiryPreset,
  TeamInviteMemberSummary,
  TeamInviteRole,
  TeamInviteSummary
} from '../../../../../shared/bots/team-invites'
import {
  createBotTeamInvite,
  listBotTeamInvites,
  revokeBotTeamInvite,
  revokeBotTeamInviteMember
} from './bot-team-invites-rpc'
import { BotTeamInviteRolePicker } from './BotTeamInviteRolePicker'
import { BotTeamInviteActiveLists } from './BotTeamInviteActiveLists'

export function BotTeamInviteModal({
  bot,
  onClose
}: {
  bot: Bot
  onClose: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const [role, setRole] = useState<TeamInviteRole>('viewer')
  const [expiryPreset, setExpiryPreset] = useState<TeamInviteExpiryPreset>('24h')
  const [singleUse, setSingleUse] = useState(true)
  const [label, setLabel] = useState('')
  const [creating, setCreating] = useState(false)
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [invites, setInvites] = useState<TeamInviteSummary[]>([])
  const [members, setMembers] = useState<TeamInviteMemberSummary[]>([])
  const [generated, setGenerated] = useState<TeamInviteCreateResult | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let active = true
    void listBotTeamInvites(bot).then((outcome) => {
      if (!active) {
        return
      }
      setLoading(false)
      if (outcome.ok) {
        setInvites(outcome.data.invites)
        setMembers(outcome.data.members)
      } else {
        setError(outcome.error)
      }
    })
    return () => {
      active = false
    }
  }, [bot])

  const handleCreate = async (): Promise<void> => {
    setError(null)
    setCreating(true)
    const outcome = await createBotTeamInvite(bot, { role, expiryPreset, singleUse, label })
    setCreating(false)
    if (!outcome.ok) {
      setError(outcome.error)
      return
    }
    setGenerated(outcome.data)
    setCopied(false)
    setLabel('')
    setInvites((prev) => [outcome.data.invite, ...prev])
  }

  const handleCopy = async (url: string): Promise<void> => {
    await copyLinkText(url, t('bots.teamInvites.linkCopied', 'Invite link copied'))
    setCopied(true)
  }

  const handleRevokeInvite = async (inviteId: string): Promise<void> => {
    setBusyId(inviteId)
    const outcome = await revokeBotTeamInvite(bot, inviteId)
    setBusyId(null)
    if (!outcome.ok) {
      toast.error(outcome.error)
      return
    }
    setInvites((prev) =>
      prev.map((item) =>
        item.inviteId === inviteId && outcome.data.invite ? outcome.data.invite : item
      )
    )
    setMembers((prev) =>
      prev.map((member) =>
        member.inviteId === inviteId && member.revokedAt === null
          ? { ...member, revokedAt: outcome.data.invite?.revokedAt ?? 1 }
          : member
      )
    )
    if (generated?.invite.inviteId === inviteId) {
      setGenerated(null)
    }
  }

  const handleRevokeMember = async (memberId: string): Promise<void> => {
    setBusyId(memberId)
    const outcome = await revokeBotTeamInviteMember(bot, memberId)
    setBusyId(null)
    if (!outcome.ok) {
      toast.error(outcome.error)
      return
    }
    setMembers((prev) =>
      prev.map((item) =>
        item.memberId === memberId && outcome.data.member ? outcome.data.member : item
      )
    )
  }

  const shareUrl = generated ? (generated.webClientUrl ?? generated.pairingUrl) : null

  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>
            {t('bots.teamInvites.modalTitle', 'Share invite link for {{name}}', { name: bot.name })}
          </DialogTitle>
          <DialogDescription>
            {t(
              'bots.teamInvites.modalDesc',
              'Teammates can join in any browser or Ceruden — no account required.'
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="scrollbar-sleek flex min-h-0 flex-col gap-4 overflow-y-auto pr-0.5">
          <BotTeamInviteRolePicker
            role={role}
            onRoleChange={setRole}
            expiryPreset={expiryPreset}
            onExpiryPresetChange={setExpiryPreset}
            singleUse={singleUse}
            onSingleUseChange={setSingleUse}
            label={label}
            onLabelChange={setLabel}
            disabled={creating}
          />

          <div className="flex justify-end">
            <Button type="button" size="sm" disabled={creating} onClick={() => void handleCreate()}>
              {creating ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : (
                <Link2 className="size-3.5" aria-hidden />
              )}
              {t('bots.teamInvites.generateLink', 'Generate invite link')}
            </Button>
          </div>

          {shareUrl && generated ? (
            <div className="flex flex-col gap-2 rounded-md border border-border bg-muted/50 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-foreground">
                  {generated.relayAttached
                    ? t('bots.teamInvites.readyRelay', 'Ready (routed via Ceruden Relay & direct)')
                    : t('bots.teamInvites.readyDirect', 'Ready (direct network link)')}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  onClick={() => void handleCopy(shareUrl)}
                >
                  {copied ? (
                    <Check className="size-3.5" aria-hidden />
                  ) : (
                    <Copy className="size-3.5" aria-hidden />
                  )}
                  {copied
                    ? t('bots.teamInvites.copied', 'Copied')
                    : t('bots.teamInvites.copyLink', 'Copy link')}
                </Button>
              </div>
              <div className="truncate rounded border border-border bg-background px-2 py-1.5 font-mono text-[11px] text-muted-foreground">
                {shareUrl}
              </div>
              <p className="text-[11px] text-muted-foreground">
                {t(
                  'bots.teamInvites.shownOnceHint',
                  'This link is shown only once and is stored hashed on disk. You can revoke it anytime.'
                )}
              </p>
            </div>
          ) : null}

          {error ? (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {error}
            </div>
          ) : null}

          {loading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden />
              {t('bots.teamInvites.loading', 'Loading active links…')}
            </div>
          ) : (
            <BotTeamInviteActiveLists
              invites={invites}
              members={members}
              busyId={busyId}
              onRevokeInvite={(id) => void handleRevokeInvite(id)}
              onRevokeMember={(id) => void handleRevokeMember(id)}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
