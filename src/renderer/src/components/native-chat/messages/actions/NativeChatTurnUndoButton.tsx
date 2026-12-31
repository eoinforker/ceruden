import { Undo2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'
import { useNativeChatRewindConfirm } from '../../slack-mirror/native-chat-slack-mirror'
import type { NativeChatRewindSurface } from './use-native-chat-rewind-host'

/** Undo on a turn's changed-files card: the same rewind its prompt offers on hover. */
export function NativeChatTurnUndoButton({
  itemId,
  rewind
}: {
  itemId: string
  rewind: NativeChatRewindSurface
}): React.JSX.Element {
  const t = useTranslate()
  const confirm = useNativeChatRewindConfirm()
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="xs"
          aria-description={rewind.disabledReason ?? undefined}
          aria-disabled={Boolean(rewind.disabledReason)}
          onClick={() => {
            if (!rewind.disabledReason) {
              void rewind.request(itemId, confirm)
            }
          }}
        >
          <Undo2 />
          {t('components.native-chat.turnDiff.undo', 'Undo')}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="top" sideOffset={4}>
        {rewind.disabledReason ??
          t(
            'components.native-chat.turnDiff.undoTip',
            'Go back to before this turn, files included'
          )}
      </TooltipContent>
    </Tooltip>
  )
}
