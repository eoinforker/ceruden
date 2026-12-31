import type { BotMascotId } from '../../../../shared/bot-avatar'

export type BotMarkArt = {
  /** The head: one heavy stroke, as the logo is drawn. */
  line: string
  thin?: string
  band?: string
  patch?: string
  fill?: string
  /** Worn over the head, which is cut back around it. */
  hat?: string
  dots?: readonly (readonly [x: number, y: number, r?: number])[]
  rings?: readonly (readonly [x: number, y: number, r: number])[]
  /** Cut from the head behind rings. */
  gap?: { d: string; width: number }
}

const FOX = 'M24 22L16 10L8 26.8V30L32 54L56 30V26.8L48 10L40 22'
const EYES = 'M18.8 29.6q3.2 3 6.4 0M38.8 29.6q3.2 3 6.4 0'
const NOSE = 'M28.8 40.8H35.2L32 45Z'

/** Each mascot redrawn on the logo's 64-unit grid, so switching styles never changes who is who. */
export const BOT_MARK_ART: Record<BotMascotId, BotMarkArt> = {
  A1: {
    line: FOX,
    thin: 'M25.6 30h12.8',
    fill: NOSE,
    rings: [
      [19.6, 31, 6],
      [44.4, 31, 6]
    ],
    gap: { d: 'M19.6 31h.01M44.4 31h.01', width: 19 }
  },
  B1: {
    line: 'M16 10L8 26.8V30L32 54L56 30V26.8L48 10',
    thin: EYES,
    fill: NOSE,
    hat: 'M20 18Q21 5 33 5T46 18ZM45 14.5h11v3.5H45Z'
  },
  D1: {
    line: FOX,
    thin: EYES,
    band: 'M23 10Q32 3 41 10',
    fill: NOSE,
    hat: 'M3.5 24h5.5v12H3.5ZM55 24h5.5v12H55Z'
  },
  E1: {
    line: FOX,
    thin: EYES,
    fill: NOSE
  },
  F1: {
    line: 'M16 10L8 26.8V30L32 54L56 30V26.8L48 10',
    thin: EYES,
    fill: NOSE,
    hat: 'M17 14Q21 4 34 3T49 12Q35 19 17 14Z'
  },
  G1: {
    line: FOX,
    thin: EYES,
    fill: NOSE,
    hat: 'M40 46H56V55Q56 59 52 59H44Q40 59 40 55ZM60 49.5v4'
  },
  H1: {
    line: FOX,
    thin: 'M38.8 29.6q3.2 3 6.4 0',
    fill: NOSE,
    dots: [[22, 30]]
  },
  H2: {
    line: 'M16 10L8 26.8V30L32 54L56 30V26.8L48 10',
    thin: EYES,
    fill: NOSE,
    hat: 'M20 18Q20 5.5 32 5.5T44 18Z',
    dots: [[32, 0, 4]]
  },
  I1: {
    line: 'M10 10L20 17H44L54 10V38L42 54H22L10 38Z',
    thin: 'M16.5 30a6 6 0 1 0 12 0a6 6 0 1 0-12 0M35.5 30a6 6 0 1 0 12 0a6 6 0 1 0-12 0',
    fill: 'M29 39.5H35L32 45Z'
  },
  J1: {
    line: 'M20 14H44L54 25V41L43 53H21L10 41V25Z',
    thin: 'M26 43q3 3 6 0q3 3 6 0M17 38h.01M47 38h.01',
    fill: 'M28.8 34.5H35.2L32 38.7Z',
    dots: [
      [22, 30],
      [42, 30],
      [13, 14, 5],
      [51, 14, 5]
    ]
  },
  K2: {
    line: FOX,
    thin: 'M18.8 29.6q3.2 3 6.4 0M49 37l5.5 6',
    fill: NOSE,
    dots: [[43, 30, 2.6]],
    rings: [[43, 30, 7]],
    gap: { d: 'M43 30h.01M49 37l5.5 6', width: 20 }
  },
  L2: {
    line: 'M26 25V9H17V27L10 34V43L21 54H43L54 43V34L47 27V9H38V25',
    fill: 'M28.8 42H35.2L32 46.2Z',
    dots: [
      [22, 38],
      [42, 38]
    ]
  },
  M1: {
    line: 'M10 10L21 20H43L54 10V40L42 54H22L10 40Z',
    thin: 'M26 45q3 3 6 0q3 3 6 0M4 32h3M57 32h3',
    fill: 'M28.8 36.5H35.2L32 40.7Z',
    dots: [
      [22, 33],
      [42, 33]
    ]
  },
  N1: {
    line: 'M20 20H44L54 30V46L46 54H18L10 46V30Z',
    thin: 'M17.5 32q3 3 6 0M40.5 32q3 3 6 0',
    band: 'M32 1l4-3',
    fill: 'M26 39.5H38V46H26Z',
    dots: [
      [32, 7, 6.5],
      [13, 19, 4.5],
      [51, 19, 4.5]
    ]
  },
  O1: {
    line: 'M25 20L16 10L10 25V38L23 53H41L54 38V25L48 10L39 20',
    thin: 'M26 45q3 3 6 0q3 3 6 0',
    fill: 'M28.8 37H35.2L32 41.2Z',
    hat: 'M22 58H42L32 64Z',
    dots: [
      [21, 32],
      [43, 32]
    ]
  },
  P3: {
    line: 'M24 22L16 10L8 26.8V30L32 54L56 30V26.8',
    fill: NOSE,
    hat: 'M45 4l2.8 5.7 6.2.9-4.5 4.4 1 6.2-5.5-2.9-5.5 2.9 1-6.2-4.5-4.4 6.2-.9Z',
    dots: [
      [22, 30],
      [42, 30]
    ]
  },
  Q1: {
    line: 'M21 14H43L54 26V41L43 53H21L10 41V26Z',
    patch: 'M19 35L25 28M45 35L39 28',
    fill: 'M28.8 38.5H35.2L32 42.7Z',
    dots: [
      [11, 12, 7],
      [53, 12, 7]
    ]
  },
  R3: {
    line: 'M12 28V16L18 10H22L28 17H36L42 10H46L52 16V28L56 35L43 52H21L8 35Z',
    thin: 'M22 38q10 8 20 0',
    dots: [
      [20, 23],
      [44, 23]
    ]
  },
  S2: {
    line: 'M12 30V40L24 54H40L52 40V30',
    thin: 'M18 32Q25 25 32 33Q39 25 46 32',
    fill: 'M28 43H36L32 48ZM10 25Q12 11 32 11T54 25Z',
    dots: [
      [24, 38],
      [40, 38],
      [32, 6, 4]
    ]
  },
  T1: {
    line: 'M23 18L18 9H12L8 17V37L21 51H43L56 37V17L52 9H46L41 18',
    fill: 'M28.8 34H35.2L32 38.2Z',
    hat: 'M32 57.5L22.5 52.5V62.5ZM32 57.5L41.5 52.5V62.5Z',
    dots: [
      [23, 28],
      [41, 28]
    ]
  }
}
