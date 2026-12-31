import Svg, { Path } from 'react-native-svg'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { FOX_EYES, FOX_HEAD, FOX_NOSE, FOX_VIEW_BOX } from './fox-mark-paths'

type Props = {
  size?: number
  color?: string
}

// The Ceruden fox: letter-weight stroke, 45 degree sides, sleepy eyes and the one ember nose.
export function CerudenLogo({ size = 24, color: colorProp }: Props) {
  const colors = useMobileColors()
  const color = colorProp ?? colors.brandSky
  return (
    <Svg width={size} height={size} viewBox={FOX_VIEW_BOX} fill="none">
      <Path
        d={FOX_HEAD}
        stroke={color}
        strokeWidth={8}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d={FOX_NOSE}
        fill={colors.brandEmber}
        stroke={colors.brandEmber}
        strokeWidth={3}
        strokeLinejoin="round"
      />
      <Path d={FOX_EYES} stroke={color} strokeWidth={4} strokeLinecap="round" />
    </Svg>
  )
}
