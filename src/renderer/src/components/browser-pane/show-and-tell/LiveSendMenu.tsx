import { Radio } from 'lucide-react'
import { AgentTargetMenuItems } from '@/components/editor/review-note-delivery/AgentTargetMenuItems'
import { useNotesSendTargets } from '@/components/editor/review-note-delivery/use-notes-send-targets'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { useTranslate } from '@/i18n/use-translate'
import type { NotesSendAgentTarget } from '@/lib/agent-session/messaging/notes-send-agent-targets'

function RunningAgents({
  worktreeId,
  onPick
}: {
  worktreeId: string
  onPick: (target: NotesSendAgentTarget) => void
}) {
  const t = useTranslate()
  const { targets, now } = useNotesSendTargets(worktreeId)
  return targets.length > 0 ? (
    <AgentTargetMenuItems sendTargets={targets} now={now} disabled={false} onPick={onPick} />
  ) : (
    <DropdownMenuItem disabled>
      {t('browser.showAndTell.live.noAgents', 'Start an agent in this workspace first')}
    </DropdownMenuItem>
  )
}

/** Picks the running agent that hears and sees the rest of the recording as it happens. */
export function LiveSendMenu({
  worktreeId,
  onPick
}: {
  worktreeId: string
  onPick: (target: NotesSendAgentTarget) => void
}): React.JSX.Element {
  const t = useTranslate()
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button size="xs" variant="ghost">
          <Radio className="size-3.5" />
          {t('browser.showAndTell.live.start', 'Send live')}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="end" className="min-w-[180px]">
        <DropdownMenuLabel>
          {t('browser.showAndTell.live.menu', 'Send everything as you go to')}
        </DropdownMenuLabel>
        <RunningAgents worktreeId={worktreeId} onPick={onPick} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
