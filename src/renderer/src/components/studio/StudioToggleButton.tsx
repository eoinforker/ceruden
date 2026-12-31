import type React from 'react'
import { SlidersHorizontal } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useTranslate } from '@/i18n/use-translate'

export type StudioToggleButtonProps = {
  studioOpen: boolean
  disabled?: boolean
  onToggleStudio: () => void
}

/** Compact header toggle that lazily activates Ceruden's Design-Engineer Studio overlay. */
export function StudioToggleButton({
  studioOpen,
  disabled = false,
  onToggleStudio
}: StudioToggleButtonProps): React.JSX.Element {
  const t = useTranslate()
  const label = t('perient.studio.toggleLabel', 'Studio')
  const tooltip = studioOpen
    ? t('perient.studio.toggleCloseTooltip', 'Close Ceruden Studio')
    : t('perient.studio.toggleOpenTooltip', 'Open Ceruden Studio (inspect, comments, critique)')

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant={studioOpen ? 'secondary-pill' : 'muted-field-icon'}
          size="xs"
          aria-pressed={studioOpen}
          aria-label={tooltip}
          disabled={disabled}
          onClick={onToggleStudio}
          className="shrink-0"
        >
          <SlidersHorizontal />
          <span>{label}</span>
        </Button>
      </TooltipTrigger>
      <TooltipContent side="bottom" sideOffset={4}>
        {tooltip}
      </TooltipContent>
    </Tooltip>
  )
}
