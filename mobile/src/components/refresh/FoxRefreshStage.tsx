import { useEffect, type ReactNode } from 'react'
import { StyleSheet, useWindowDimensions, View } from 'react-native'
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
  type SharedValue
} from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg'
import { useMobileColors } from '../../theme/use-mobile-color-scheme'
import { FOX_OUTLINE, FOX_OUTLINE_SCALE, FOX_OUTLINE_VIEW_BOX } from '../icons/fox-mark-paths'
import { FoxRefreshGlow, GLOW_HEIGHT, GLOW_WIDTH } from './FoxRefreshGlow'
import {
  FOX_SIZE,
  grownAt,
  LINE_BAND,
  LINE_BASE,
  linePath,
  lineY,
  markY,
  stretchAt,
  stretchX,
  stretchY
} from './fox-refresh-motion'
import { RefreshingFox } from './RefreshingFox'
import { DISSOLVE_MS, type FoxRefresh } from './use-fox-refresh'

// Drawn at twice its size and scaled down, so the stretch never blurs it.
const RASTER = 2
const DRAWN = FOX_SIZE * RASTER
const OUTLINE_DRAWN = DRAWN * FOX_OUTLINE_SCALE
// As far as a list can be dragged past its top.
const LONG_PULL = 600
const HUG_OPACITY = 0.55

const SNAP = { stiffness: 260, damping: 10, mass: 1 }
const LIFT = { stiffness: 190, damping: 15, mass: 1 }
const ECHO = { duration: 620, easing: Easing.out(Easing.cubic) }

const AnimatedPath = Animated.createAnimatedComponent(Path)

/**
 * Pull to refresh, drawn behind a list: the fox is pulled up out of the hairline at the list's edge,
 * snaps free on release and floats until the refresh ends. The list's BrandRefreshControl alone
 * decides when to refresh.
 */
export function FoxRefreshStage({ fox, children }: { fox: FoxRefresh; children: ReactNode }) {
  // Same tree either way, so switching Reduce Motion never remounts the list.
  return (
    <View style={styles.stage}>
      {fox.shown ? <FoxRefreshDrawing fox={fox} /> : null}
      {children}
    </View>
  )
}

function FoxRefreshDrawing({ fox }: { fox: FoxRefresh }) {
  const { offset, phase, pulls } = fox
  const colors = useMobileColors()
  const { width } = useWindowDimensions()
  const free = phase === 'floating' || phase === 'settled'
  const freed = useSharedValue(0)
  const stretch = useSharedValue(0)
  const lift = useSharedValue(0)
  const echo = useSharedValue(1)
  const ripple = useSharedValue(1)
  const glow = useSharedValue(0)
  const breath = useSharedValue(0)
  const dissolve = useSharedValue(0)

  useEffect(() => {
    if (!free) {
      return
    }
    freed.set(1)
    dissolve.set(0)
    stretch.set(
      withSequence(
        withTiming(stretchAt(Math.max(0, -offset.get())), { duration: 0 }),
        withSpring(0, SNAP)
      )
    )
    lift.set(withSpring(1, LIFT))
    echo.set(withSequence(withTiming(0, { duration: 0 }), withTiming(1, ECHO)))
    ripple.set(
      withSequence(
        withTiming(0.001, { duration: 0 }),
        withTiming(1, { duration: 1500, easing: Easing.linear })
      )
    )
    glow.set(withDelay(420, withTiming(1, { duration: 480, easing: Easing.out(Easing.quad) })))
    breath.set(
      withRepeat(withTiming(1, { duration: 1300, easing: Easing.inOut(Easing.sin) }), -1, true)
    )
    return () => {
      cancelAnimation(breath)
      glow.set(withTiming(0, { duration: DISSOLVE_MS }))
      dissolve.set(withTiming(1, { duration: DISSOLVE_MS, easing: Easing.inOut(Easing.quad) }))
    }
  }, [breath, dissolve, echo, free, freed, glow, lift, offset, ripple, stretch])

  // A new pull starts from the line again, once the last mark has gone.
  useAnimatedReaction(
    () => pulls.get(),
    (now, before) => {
      if (now !== before && dissolve.get() === 1) {
        freed.set(0)
        lift.set(0)
        stretch.set(0)
        dissolve.set(0)
      }
    },
    [dissolve, freed, lift, pulls, stretch]
  )

  const line = useAnimatedStyle(() => {
    const pull = Math.max(0, -offset.get())
    return {
      opacity: Math.min(1, pull / 18),
      transform: [{ translateY: lineY(pull) - LINE_BASE }]
    }
  }, [offset])
  const lineProps = useAnimatedProps(
    () => ({
      d: linePath(width, Math.max(0, -offset.get()), freed.get() === 0, ripple.get())
    }),
    [freed, offset, ripple, width]
  )
  const place = useAnimatedStyle(() => {
    const pull = Math.max(0, -offset.get())
    return {
      opacity: Math.min(1, pull / 18),
      transform: [{ translateY: markY(pull, lift.get()) }]
    }
  }, [lift, offset])
  const mark = useAnimatedStyle(() => {
    const pull = Math.max(0, -offset.get())
    const attached = freed.get() === 0
    const by = attached ? stretchAt(pull) : stretch.get()
    const grown = attached
      ? grownAt(pull)
      : grownAt(pull) + (1 - grownAt(pull)) * Math.min(1, lift.get())
    return {
      transform: [
        { scaleX: (stretchX(by) * grown) / RASTER },
        { scaleY: (stretchY(by) * grown) / RASTER }
      ]
    }
  }, [freed, lift, offset, stretch])
  const hug = useAnimatedStyle(() => {
    const pull = Math.max(0, -offset.get())
    return { opacity: freed.get() === 0 ? HUG_OPACITY * Math.min(1, stretchAt(pull) * 1.6) : 0 }
  }, [freed, offset])
  // The window slides up off the mark, which stays put: it goes from the chin to the ears.
  const window = useAnimatedStyle(
    () => ({
      opacity: 1 - dissolve.get() ** 3,
      transform: [{ translateY: -DRAWN * dissolve.get() }]
    }),
    [dissolve]
  )
  const inWindow = useAnimatedStyle(
    () => ({ transform: [{ translateY: DRAWN * dissolve.get() }] }),
    [dissolve]
  )
  const light = useAnimatedStyle(
    () => ({
      opacity: glow.get() * (0.72 + 0.28 * breath.get()),
      transform: [{ scale: (0.85 + 0.15 * glow.get()) * (0.96 + 0.08 * breath.get()) }]
    }),
    [breath, glow]
  )

  return (
    <View
      style={styles.clip}
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[styles.line, line]}>
        <Svg width={width} height={LINE_BAND} fill="none">
          <Defs>
            <LinearGradient
              id="foxLine"
              gradientUnits="userSpaceOnUse"
              x1={0}
              y1={0}
              x2={width}
              y2={0}
            >
              <Stop offset="0" stopColor={colors.brandSky} stopOpacity={0.08} />
              <Stop offset="0.5" stopColor={colors.brandSky} stopOpacity={0.75} />
              <Stop offset="1" stopColor={colors.brandSky} stopOpacity={0.08} />
            </LinearGradient>
          </Defs>
          <AnimatedPath animatedProps={lineProps} stroke="url(#foxLine)" strokeWidth={1} />
        </Svg>
      </Animated.View>
      <Animated.View style={[styles.place, place]}>
        <Animated.View style={[styles.glow, light]}>
          <FoxRefreshGlow />
        </Animated.View>
        <FoxEcho progress={echo} from={0} grow={0.4} strength={0.6} />
        <FoxEcho progress={echo} from={0.16} grow={0.75} strength={0.4} />
        <Animated.View style={[styles.mark, mark]}>
          <Animated.View style={[styles.outline, hug]}>
            <FoxOutline />
          </Animated.View>
          <Animated.View style={[styles.window, window]}>
            <Animated.View style={inWindow}>
              <RefreshingFox size={DRAWN} refreshing={free} />
            </Animated.View>
          </Animated.View>
        </Animated.View>
      </Animated.View>
    </View>
  )
}

/** An outline left behind by the snap: it starts as tall as the pull and opens out as it fades. */
function FoxEcho(props: {
  progress: SharedValue<number>
  /** The share of the echo's run it waits out, so two trail each other. */
  from: number
  grow: number
  strength: number
}) {
  const { from, grow, progress, strength } = props
  const style = useAnimatedStyle(() => {
    const run = Math.max(0, (progress.get() - from) / (1 - from))
    return {
      opacity: run === 0 ? 0 : strength * (1 - run),
      transform: [
        { translateY: 5 * (1 - run) },
        { scaleX: (0.75 + (0.25 + grow) * run) / RASTER },
        { scaleY: (1.45 + (grow - 0.45) * run) / RASTER }
      ]
    }
  }, [from, grow, progress, strength])
  return (
    <Animated.View style={[styles.echo, style]}>
      <FoxOutline />
    </Animated.View>
  )
}

function FoxOutline() {
  const colors = useMobileColors()
  return (
    <Svg width={OUTLINE_DRAWN} height={OUTLINE_DRAWN} viewBox={FOX_OUTLINE_VIEW_BOX} fill="none">
      <Path d={FOX_OUTLINE} stroke={colors.brandSky} strokeWidth={1.5} strokeLinejoin="round" />
    </Svg>
  )
}

const styles = StyleSheet.create({
  stage: { flex: 1 },
  clip: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: LONG_PULL,
    overflow: 'hidden'
  },
  line: { position: 'absolute', top: 0, left: 0 },
  // A point: its children centre themselves on it.
  place: { position: 'absolute', top: 0, left: '50%', width: 0, height: 0 },
  glow: { position: 'absolute', left: -GLOW_WIDTH / 2, top: -GLOW_HEIGHT / 2 },
  echo: { position: 'absolute', left: -OUTLINE_DRAWN / 2, top: -OUTLINE_DRAWN / 2 },
  mark: {
    position: 'absolute',
    left: -DRAWN / 2,
    top: -DRAWN / 2,
    width: DRAWN,
    height: DRAWN
  },
  outline: {
    position: 'absolute',
    left: (DRAWN - OUTLINE_DRAWN) / 2,
    top: (DRAWN - OUTLINE_DRAWN) / 2
  },
  window: { overflow: 'hidden' }
})
