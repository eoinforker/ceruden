import type { BotMascotId } from '../../../../shared/bot-avatar'

export type BotShapeArt = {
  line: string
  /** The second, softer part. */
  accent: string
  /** The accent is the logo's nose. */
  nose?: boolean
}

/** One form per mascot from the logo's own parts: its heavy stroke, 45 degree cuts, open gaps and nose. */
export const BOT_SHAPE_ART: Record<BotMascotId, BotShapeArt> = {
  A1: { line: 'M25 10L9 26V38L25 54M39 10L55 26V38L39 54', accent: 'M32 25V39' },
  B1: { line: 'M23 9L10 19V42L32 55L54 42V19L41 9', accent: 'M32 11V34' },
  D1: {
    line: 'M10 23V10H23M41 10H54V23M54 41V54H41M23 54H10V41',
    accent: 'M32 24L40 32L32 40L24 32Z'
  },
  E1: { line: 'M24 12L8 32L24 52M40 12L56 32L40 52', accent: 'M27 28.4H37L32 34.8Z', nose: true },
  F1: { line: 'M8 12V26L32 52L56 26V12', accent: 'M23 12L32 22L41 12' },
  G1: { line: 'M22 9H42L55 22V42L42 55H22L9 42V22Z', accent: 'M27 28.4H37L32 34.8Z', nose: true },
  H1: { line: 'M8 34L32 10L56 34', accent: 'M17 54L32 39L47 54' },
  H2: { line: 'M8 25L20 12L32 25L44 12L56 25', accent: 'M8 51L20 38L32 51L44 38L56 51' },
  I1: { line: 'M23 14L7 32L23 50L39 32Z', accent: 'M39 14L57 32L39 50' },
  J1: { line: 'M20 10H54V44L44 54H10V20Z', accent: 'M32 23L41 32L32 41L23 32Z' },
  K2: { line: 'M32 8L54 20V44L32 56L10 44V20Z', accent: 'M21 29L32 35V44M32 35L43 29' },
  L2: { line: 'M8 52L22 12L32 32L42 12L56 52', accent: 'M27 46H37L32 51.6Z', nose: true },
  M1: { line: 'M20 9L32 21L44 9M20 55L32 43L44 55', accent: 'M9 20L21 32L9 44M55 20L43 32L55 44' },
  N1: { line: 'M8 54V41H24V27H40V13H56', accent: 'M38 54H56V41' },
  O1: { line: 'M32 9L56 52H8Z', accent: 'M27 36H37L32 41.6Z', nose: true },
  P3: { line: 'M32 9V55', accent: 'M11.5 20.5L52.5 43.5M52.5 20.5L11.5 43.5' },
  Q1: { line: 'M8 54V30L32 8L56 30V54', accent: 'M24 54V39L32 31L40 39V54' },
  R3: { line: 'M10 12L30 32L10 52', accent: 'M37 52H55' },
  S2: { line: 'M19 21L32 8L45 21M19 43L32 56L45 43', accent: 'M14 32H50' },
  T1: { line: 'M11 10H53L32 29Z', accent: 'M11 54H53L32 35Z' }
}
