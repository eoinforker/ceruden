import { RefreshControl, type RefreshControlProps } from 'react-native'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'

type Props = Omit<
  RefreshControlProps,
  'tintColor' | 'colors' | 'progressBackgroundColor' | 'onRefresh'
> & {
  onRefresh: () => void
  /** FoxRefreshStage draws the state, so iOS keeps its control (gesture, haptic, VoiceOver) but no spinner. */
  spinnerHidden?: boolean
}

/** The platform's pull to refresh in the brand colour. It passes on the scroll view Android nests in it. */
export function BrandRefreshControl({ onRefresh, spinnerHidden = false, ...props }: Props) {
  const colors = useMobileColors()
  return (
    <RefreshControl
      {...props}
      onRefresh={() => {
        // A second pull while one runs must not start another read.
        if (!props.refreshing) {
          onRefresh()
        }
      }}
      tintColor={spinnerHidden ? 'transparent' : colors.accentBlue}
      colors={[colors.accentBlue]}
      progressBackgroundColor={colors.sheetGroup}
    />
  )
}
