import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { RailPageHeader } from '@/components/rail-page/RailPageHeader'
import { useTranslate } from '@/i18n/use-translate'

type MobilePageToolbarProps = {
  showMobileButton: boolean
  onClose: () => void
  onToggleMobileSidebarButton: () => void
}

export function MobilePageToolbar({
  showMobileButton,
  onClose,
  onToggleMobileSidebarButton
}: MobilePageToolbarProps): React.JSX.Element {
  const t = useTranslate()
  const sidebarToggleLabel = showMobileButton
    ? t('auto.components.mobile.MobilePageToolbar.c669abcf8f', 'Hide from sidebar')
    : t('auto.components.mobile.MobilePageToolbar.fb5f28330e', 'Show in sidebar')
  const sidebarToggleTooltip = showMobileButton
    ? t('auto.components.mobile.MobilePageToolbar.e1c7b4a92d', 'Configure in Settings > Mobile.')
    : t(
        'auto.components.mobile.MobilePageToolbar.f3d8e5b71a',
        'Adds the shortcut back to the sidebar.'
      )

  return (
    <RailPageHeader
      title={t('auto.components.mobile.MobileHero.5410d55d79', 'Ceruden Mobile')}
      actions={
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="outline" size="toolbar" onClick={onToggleMobileSidebarButton}>
              {sidebarToggleLabel}
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom" sideOffset={6}>
            {sidebarToggleTooltip}
          </TooltipContent>
        </Tooltip>
      }
      close={{
        label: t('auto.components.mobile.MobilePageToolbar.9883b58693', 'Close Ceruden Mobile'),
        onClose
      }}
    />
  )
}
