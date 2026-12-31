import { css, cubicBezier, type CSSAnimationProperties } from 'react-native-reanimated'
import { ease, loop } from './motion-tokens'

// Endless loops for a MotionView's style array (never spread: the page needs the registered style).
// Reanimated CSS animations run them on the UI thread; the page compiles them to real CSS.

/** Opacity 1 → `minOpacity` → 1 over `duration`. Build at module scope; callers drop it under Reduce Motion. */
export function createPulseLoop({
  duration = loop.pulse,
  minOpacity = 0.3
}: { duration?: number; minOpacity?: number } = {}): CSSAnimationProperties {
  return {
    animationName: css.keyframes({ from: { opacity: 1 }, to: { opacity: minOpacity } }),
    animationDuration: duration / 2,
    animationDirection: 'alternate',
    animationIterationCount: 'infinite',
    animationTimingFunction: cubicBezier(...ease.inOut)
  }
}
