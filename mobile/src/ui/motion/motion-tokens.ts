import type { MotionCurve } from '../../components/motion/sheet-motion-values'

// Endless loops, in ms: a skeleton's full pulse (there and back).
export const loop = {
  pulse: 3000
} as const

// Cubic-bezier control points, for Easing.bezier(...curve) natively and cubic-bezier() on pages.
export const ease = {
  inOut: [0.77, 0, 0.175, 1]
} as const satisfies Record<string, MotionCurve>
