import Svg, { Defs, Ellipse, G, Path, RadialGradient, Stop } from 'react-native-svg'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'

export const GLOW_WIDTH = 220
export const GLOW_HEIGHT = 96

// Uneven, so they read as light rather than as a spinner's spokes.
const RAYS = [
  { angle: 34, reach: 45 },
  { angle: 86, reach: 31 },
  { angle: 143, reach: 48 },
  { angle: 211, reach: 44 },
  { angle: 268, reach: 29 },
  { angle: 327, reach: 50 }
]

/** The light behind the floating fox: a soft bloom, a few thin rays and one flat flare. */
export function FoxRefreshGlow() {
  const { brandSky } = useMobileColors()
  return (
    <Svg
      width={GLOW_WIDTH}
      height={GLOW_HEIGHT}
      viewBox={`${-GLOW_WIDTH / 2} ${-GLOW_HEIGHT / 2} ${GLOW_WIDTH} ${GLOW_HEIGHT}`}
      fill="none"
    >
      <Defs>
        <RadialGradient id="foxBloom" cx="50%" cy="50%" rx="50%" ry="50%" fx="50%" fy="50%">
          <Stop offset="0" stopColor={brandSky} stopOpacity={0.42} />
          <Stop offset="0.4" stopColor={brandSky} stopOpacity={0.17} />
          <Stop offset="0.75" stopColor={brandSky} stopOpacity={0.04} />
          <Stop offset="1" stopColor={brandSky} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient
          id="foxRay"
          gradientUnits="userSpaceOnUse"
          cx={0}
          cy={0}
          r={50}
          fx={0}
          fy={0}
        >
          <Stop offset="0.36" stopColor={brandSky} stopOpacity={0} />
          <Stop offset="0.5" stopColor={brandSky} stopOpacity={0.6} />
          <Stop offset="1" stopColor={brandSky} stopOpacity={0} />
        </RadialGradient>
        <RadialGradient
          id="foxFlare"
          gradientUnits="userSpaceOnUse"
          cx={0}
          cy={0}
          r={108}
          fx={0}
          fy={0}
        >
          <Stop offset="0.14" stopColor={brandSky} stopOpacity={0.9} />
          <Stop offset="1" stopColor={brandSky} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Ellipse cx={0} cy={0} rx={76} ry={33} fill="url(#foxBloom)" />
      {RAYS.map(({ angle, reach }) => (
        <G key={angle} rotation={angle}>
          <Path d={`M16 0L30 -0.6L${reach} 0L30 0.6Z`} fill="url(#foxRay)" />
        </G>
      ))}
      <Path d="M-108 0Q0 -1.6 108 0Q0 1.6 -108 0Z" fill="url(#foxFlare)" />
    </Svg>
  )
}
