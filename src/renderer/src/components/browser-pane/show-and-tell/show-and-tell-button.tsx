import { Video } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'

/** Starts a recording; while one is open its card holds Stop and Discard. */
export function ShowAndTellButton({
  open,
  disabled,
  onStart
}: {
  open: boolean
  disabled: boolean
  onStart: () => void
}): React.JSX.Element {
  const t = useTranslate()
  const label = t('browser.showAndTell.startLabel', 'Show and tell: record this page')
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={open ? 'default' : 'muted-field-icon'}
          size="icon-xs"
          aria-label={label}
          aria-pressed={open}
          disabled={disabled}
          onClick={open ? undefined : onStart}
        >
          <Video className="size-3.5" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        {label}
      </TooltipContent>
    </Tooltip>
  )
}
