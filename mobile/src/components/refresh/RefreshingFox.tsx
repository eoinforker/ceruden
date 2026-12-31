import { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming
} from 'react-native-reanimated'
import Svg, { Path } from 'react-native-svg'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { FOX_EYES, FOX_HEAD, FOX_NOSE, FOX_VIEW_BOX } from '../icons/fox-mark-paths'

// Shares of the drawn size.
const BOB = 0.04
const GLANCE = 0.04
const SETTLE = { duration: 160, easing: Easing.out(Easing.cubic) }
const GLANCE_TIMING = { duration: 220, easing: Easing.inOut(Easing.cubic) }
const BOB_TIMING = { duration: 620, easing: Easing.inOut(Easing.sin) }

/** The fox mark in three layers: at rest it is the logo; while refreshing it bobs, glances and blinks. */
export function RefreshingFox({ size, refreshing }: { size: number; refreshing: boolean }) {
  const colors = useMobileColors()
  const bob = useSharedValue(0)
  const glance = useSharedValue(0)
  const lids = useSharedValue(1)
  useEffect(() => {
    if (!refreshing) {
      bob.set(withTiming(0, SETTLE))
      glance.set(withTiming(0, SETTLE))
      lids.set(withTiming(1, SETTLE))
      return
    }
    // Starts after the pop settles.
    bob.set(withDelay(900, withRepeat(withTiming(-1, BOB_TIMING), -1, true)))
    glance.set(
      withRepeat(
        withSequence(
          withDelay(900, withTiming(-1, GLANCE_TIMING)),
          withDelay(500, withTiming(1, GLANCE_TIMING)),
          withDelay(500, withTiming(0, GLANCE_TIMING))
        ),
        -1
      )
    )
    lids.set(
      withRepeat(
        withSequence(
          withDelay(1500, withTiming(0.1, { duration: 80 })),
          withTiming(1, { duration: 130 })
        ),
        -1
      )
    )
  }, [bob, glance, lids, refreshing])
  const bobStyle = useAnimatedStyle(
    () => ({ transform: [{ translateY: bob.get() * size * BOB }] }),
    [bob, size]
  )
  const noseStyle = useAnimatedStyle(
    () => ({ transform: [{ translateX: glance.get() * size * GLANCE * 0.6 }] }),
    [glance, size]
  )
  const eyesStyle = useAnimatedStyle(
    () => ({
      transform: [{ translateX: glance.get() * size * GLANCE }, { scaleY: lids.get() }]
    }),
    [glance, lids, size]
  )
  const box = { width: size, height: size }
  return (
    <Animated.View style={[box, bobStyle]}>
      <Svg width={size} height={size} viewBox={FOX_VIEW_BOX} fill="none">
        <Path
          d={FOX_HEAD}
          stroke={colors.brandSky}
          strokeWidth={8}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
      <View style={StyleSheet.absoluteFill}>
        <Animated.View style={[box, eyesStyle]}>
          <Svg width={size} height={size} viewBox={FOX_VIEW_BOX} fill="none">
            <Path d={FOX_EYES} stroke={colors.brandSky} strokeWidth={4} strokeLinecap="round" />
          </Svg>
        </Animated.View>
      </View>
      <View style={StyleSheet.absoluteFill}>
        <Animated.View style={[box, noseStyle]}>
          <Svg width={size} height={size} viewBox={FOX_VIEW_BOX} fill="none">
            <Path
              d={FOX_NOSE}
              fill={colors.brandEmber}
              stroke={colors.brandEmber}
              strokeWidth={3}
              strokeLinejoin="round"
            />
          </Svg>
        </Animated.View>
      </View>
    </Animated.View>
  )
}
