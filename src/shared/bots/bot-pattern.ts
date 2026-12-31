// The patterns drawn large behind the starter bots, on desktop and phone. Each is path data in one square whose
// bottom centre is 0,0, sized for a bot 480 units wide standing there.
export const BOT_PATTERN_SIZE = 2000
export const BOT_PATTERN_VIEW_BOX = `${-BOT_PATTERN_SIZE / 2} ${-BOT_PATTERN_SIZE} ${BOT_PATTERN_SIZE} ${BOT_PATTERN_SIZE}`
/** How wide the bot in front is drawn, in the pattern's units. */
export const BOT_PATTERN_BOT_WIDTH = 480

export type BotPattern = {
  /** A deeper shade of the bot's own colour. */
  color: string
  fill?: string
  stroke?: { d: string; width: number }
}

const LEFT = -BOT_PATTERN_SIZE / 2

function steps(count: number): number[] {
  return Array.from({ length: count }, (_, index) => index)
}

/** Rings spreading out from the magnifying glass. */
function rings(): string {
  return steps(20)
    .map((ring) => {
      const r = 130 + ring * 98
      return `M${76 - r} -172a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`
    })
    .join('')
}

const CODE_WIDTH = 720
/** Each row: how far in it starts, then its words; 'open' and 'close' are brackets. */
const CODE_ROWS: readonly (readonly [number, ...(number | 'open' | 'close')[]])[] = [
  [0, 'open', 190, 110, 'close'],
  [1, 240, 70, 130],
  [1, 'open', 120, 210, 'close'],
  [2, 90, 260],
  [2, 200, 60, 100],
  [1, 'open', 150, 'close', 90],
  [0, 'open', 110, 260, 'close']
]

/** Lines of code, opened and closed by the brackets the Ceruden mark is made of. */
function codeLines(): string {
  return steps(24)
    .flatMap((row) =>
      steps(4).flatMap((column) => {
        const [indent, ...words] = CODE_ROWS[(row + column * 3) % CODE_ROWS.length]
        const y = -44 - row * 88
        let x = LEFT - 80 + column * CODE_WIDTH + indent * 80
        return words.map((word) => {
          const from = x
          x += (typeof word === 'number' ? word : 26) + 66
          return word === 'open'
            ? `M${from + 26} ${y - 26}l-26 26l26 26`
            : word === 'close'
              ? `M${from} ${y - 26}l26 26l-26 26`
              : `M${from} ${y}h${word}`
        })
      })
    )
    .join('')
}

const TILE = 122
/** Drawn from each tile's centre with relative commands, after the move to where they start. */
const SHAPES: readonly (readonly [x: number, y: number, d: string][])[] = [
  [[0, -52, 'a52 52 0 1 1 0 104a52 52 0 1 1 0 -104z']],
  [[-52, 52, 'v-104a104 104 0 0 1 104 104z']],
  [
    [
      -34,
      -52,
      'h68a18 18 0 0 1 18 18v68a18 18 0 0 1 -18 18h-68a18 18 0 0 1 -18 -18v-68a18 18 0 0 1 18 -18z'
    ]
  ],
  [[-52, 26, 'a52 52 0 0 1 104 0z']],
  [[52, -52, 'v104a104 104 0 0 1 -104 -104z']],
  [[0, -50, 'l56 100h-112z']],
  [
    [-52, -44, 'h104v36h-104z'],
    [-52, 10, 'h64v36h-64z']
  ]
]

/** A page's worth of layout blocks. */
function layoutShapes(): string {
  return steps(17)
    .flatMap((row) =>
      steps(17).flatMap((column) =>
        SHAPES[(row * 3 + column * 2) % SHAPES.length].map(
          ([x, y, d]) => `M${x + (column - 8) * TILE} ${y - TILE / 2 - row * TILE}${d}`
        )
      )
    )
    .join('')
}

/** Lily pads, and the ripple around each. */
function lilyPads(): { pads: string; ripples: string } {
  const all = steps(11).flatMap((row) =>
    steps(9).map((column) => {
      const seed = row * 5 + column * 3
      const scale = [0.92, 0.6, 0.78, 0.5][seed % 4]
      const cx = (column - 4) * 224 + (row % 2) * 112 + ((seed % 3) - 1) * 18
      const cy = -70 - row * 178
      const turn = (((seed * 67) % 360) * Math.PI) / 180
      const at = (x: number, y: number): string => {
        const px = cx + scale * (x * Math.cos(turn) - y * Math.sin(turn))
        const py = cy + scale * (x * Math.sin(turn) + y * Math.cos(turn))
        return `${px.toFixed(1)} ${py.toFixed(1)}`
      }
      const pad = (90 * scale).toFixed(1)
      const ripple = (116 * scale).toFixed(1)
      return {
        pad: `M${at(14, 0)}L${at(88, -17)}A${pad} ${pad} 0 1 0 ${at(88, 17)}Z`,
        ripple: `M${at(113, -26)}A${ripple} ${ripple} 0 1 0 ${at(113, 26)}`
      }
    })
  )
  return {
    pads: all.map(({ pad }) => pad).join(''),
    ripples: all.map(({ ripple }) => ripple).join('')
  }
}

/** The pattern behind a starter bot, by its template id; the other templates have none. */
export function botPattern(templateId: string): BotPattern | null {
  switch (templateId) {
    case 'bug-investigation':
      return { color: '#f0b880', stroke: { d: rings(), width: 46 } }
    case 'pr-review':
      return { color: '#eace6e', stroke: { d: codeLines(), width: 34 } }
    case 'design-review':
      return { color: '#ecabba', fill: layoutShapes() }
    case 'dependency-updates': {
      const { pads, ripples } = lilyPads()
      return { color: '#b9a1e3', fill: pads, stroke: { d: ripples, width: 7 } }
    }
    default:
      return null
  }
}

const PATTERNED_TEMPLATES = [
  'bug-investigation',
  'pr-review',
  'design-review',
  'dependency-updates'
]
// The starter bots' own pictures keep their own patterns.
const MASCOT_TEMPLATES: Readonly<Record<string, string>> = {
  K2: 'bug-investigation',
  I1: 'pr-review',
  F1: 'design-review',
  R3: 'dependency-updates'
}

/** Any bot's pattern, always the same one for the same picture. */
export function botPatternForMascot(mascot: string): BotPattern {
  const code = [...mascot].reduce((sum, letter) => sum + letter.charCodeAt(0), 0)
  const id = MASCOT_TEMPLATES[mascot] ?? PATTERNED_TEMPLATES[code % PATTERNED_TEMPLATES.length]
  return botPattern(id)!
}
