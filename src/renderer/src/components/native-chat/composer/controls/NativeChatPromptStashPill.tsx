import { Archive, ArchiveRestore } from 'lucide-react'
import { memo } from 'react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'

export type NativeChatPromptStashView = {
  readonly canStash: boolean
  readonly stashedCount: number
  readonly stashedPreview: string | null
  readonly disabled?: boolean
  readonly onStash: () => void
  readonly onRestore: () => void
}

function formatStashPreview(text: string): string {
  const singleLine = text.trim().replace(/\s+/g, ' ')
  return singleLine.length > 64 ? `${singleLine.slice(0, 63)}…` : singleLine
}

export const NativeChatPromptStashPill = memo(function NativeChatPromptStashPill({
  stash
}: {
  stash: NativeChatPromptStashView
}): React.JSX.Element | null {
  const t = useTranslate()
  const { canStash, stashedCount, stashedPreview, disabled = false, onStash, onRestore } = stash
  if (!canStash && stashedCount === 0) {
    return null
  }
  const stashLabel = t('components.native-chat.promptStash.stash', 'Stash')
  const stashTooltip = t(
    'components.native-chat.promptStash.stashTooltip',
    'Park this draft locally for later'
  )
  const restoreLabel =
    stashedCount > 1
      ? t('components.native-chat.promptStash.restoreCount', 'Restore ({{count}})', {
          count: stashedCount
        })
      : t('components.native-chat.promptStash.restore', 'Restore stash')
  const restoreTooltip = stashedPreview
    ? t('components.native-chat.promptStash.restorePreview', 'Restore: {{preview}}', {
        preview: formatStashPreview(stashedPreview)
      })
    : t('components.native-chat.promptStash.restoreTooltip', 'Pop parked draft back into composer')

  return (
    <span data-native-chat-prompt-stash="" className="inline-flex items-center gap-0.5">
      {canStash ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size={stashedCount > 0 ? 'icon-xs' : 'xs'}
              disabled={disabled}
              aria-label={stashLabel}
              onMouseDown={(event) => event.preventDefault()}
              onClick={onStash}
            >
              <Archive className="size-3.5" />
              {stashedCount > 0 ? null : <span>{stashLabel}</span>}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            {stashTooltip}
          </TooltipContent>
        </Tooltip>
      ) : null}
      {stashedCount > 0 ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="xs"
              disabled={disabled}
              aria-label={restoreLabel}
              onMouseDown={(event) => event.preventDefault()}
              onClick={onRestore}
            >
              <ArchiveRestore className="size-3.5" />
              <span>{restoreLabel}</span>
            </Button>
          </TooltipTrigger>
          <TooltipContent side="top" sideOffset={4}>
            {restoreTooltip}
          </TooltipContent>
        </Tooltip>
      ) : null}
    </span>
  )
})
