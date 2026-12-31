import { mapCssPropToTailwind, type ManualEditStyles } from '../../../../../shared/studio'

export type TailwindScale = 'spacing' | 'radius' | 'text' | 'weight' | 'color'

export type TailwindSetup = {
  /** Null when the project does not say; names that changed between versions are then not used. */
  major: number | null
  /** Scales the project redefines, where a default name may mean another size. */
  customised: ReadonlySet<TailwindScale>
  remPx: number
}

type Styles = Partial<ManualEditStyles>
type StyleProp = keyof ManualEditStyles

const SPACING_STEPS = new Set([
  0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44,
  48, 52, 56, 60, 64, 72, 80, 96
])
const FONT_SIZES = new Map([
  [12, 'xs'],
  [14, 'sm'],
  [16, 'base'],
  [18, 'lg'],
  [20, 'xl'],
  [24, '2xl'],
  [30, '3xl'],
  [36, '4xl'],
  [48, '5xl'],
  [60, '6xl'],
  [72, '7xl'],
  [96, '8xl'],
  [128, '9xl']
])
const RADII = new Map([
  [0, 'rounded-none'],
  [6, 'rounded-md'],
  [8, 'rounded-lg'],
  [12, 'rounded-xl'],
  [16, 'rounded-2xl'],
  [24, 'rounded-3xl'],
  [9999, 'rounded-full']
])
const SMALL_RADII: Record<number, readonly [number, string][]> = {
  3: [
    [2, 'rounded-sm'],
    [4, 'rounded']
  ],
  4: [
    [2, 'rounded-xs'],
    [4, 'rounded-sm']
  ]
}
const WEIGHTS: Record<string, string> = {
  '100': 'thin',
  '200': 'extralight',
  '300': 'light',
  '400': 'normal',
  '500': 'medium',
  '600': 'semibold',
  '700': 'bold',
  '800': 'extrabold',
  '900': 'black'
}
const PLAIN_COLORS: Record<string, string> = {
  '#fff': 'white',
  '#ffffff': 'white',
  'rgb(255,255,255)': 'white',
  '#000': 'black',
  '#000000': 'black',
  'rgb(0,0,0)': 'black',
  transparent: 'transparent'
}
const SIDES = ['Top', 'Right', 'Bottom', 'Left'] as const
const BORDER_SIDES = [
  ['borderTopWidth', 't'],
  ['borderRightWidth', 'r'],
  ['borderBottomWidth', 'b'],
  ['borderLeftWidth', 'l']
] as const

function pxOf(value: string): number | null {
  const found = /^(-?\d+(?:\.\d+)?)px$/.exec(value.trim())
  return found ? Number(found[1]) : null
}

/** A value inside square brackets, or null when it could not be written there as it stands. */
function bracketed(value: string): string | null {
  const text = value.trim().replace(/\s*,\s*/g, ',')
  return /^[\w\s.,%#()+*/-]+$/.test(text) && !text.includes('_')
    ? `[${text.replace(/\s+/g, '_')}]`
    : null
}

function spacing(prefix: string, value: string, setup: TailwindSetup): string | null {
  if (value === 'auto' || (value === '100%' && /^(?:w|h)$/.test(prefix))) {
    return `${prefix}-${value === 'auto' ? 'auto' : 'full'}`
  }
  const px = pxOf(value)
  if (px !== null && !setup.customised.has('spacing')) {
    const sign = px < 0 ? '-' : ''
    const step = (Math.abs(px) * 4) / setup.remPx
    if (SPACING_STEPS.has(step) && !(prefix === 'min-h' && setup.major !== 4)) {
      return `${sign}${prefix}-${step}`
    }
    if (Math.abs(px) === 1 && prefix !== 'min-h') {
      return `${sign}${prefix}-px`
    }
  }
  const raw = bracketed(value)
  return raw && `${prefix}-${raw}`
}

/** Four equal sides become one class, equal pairs become `px`/`py`. */
function boxSides(root: 'padding' | 'margin', styles: Styles, setup: TailwindSetup) {
  const letter = root === 'padding' ? 'p' : 'm'
  const [top, right, bottom, left] = SIDES.map((side) => styles[`${root}${side}`]?.trim())
  const made: (string | null)[] = []
  const add = (suffix: string, value: string | undefined): void => {
    if (value) {
      made.push(spacing(`${letter}${suffix}`, value, setup))
    }
  }
  if (styles[root]) {
    add('', styles[root])
  }
  if (top && top === right && top === bottom && top === left) {
    add('', top)
    return made
  }
  if (left && left === right) {
    add('x', left)
  } else {
    add('r', right)
    add('l', left)
  }
  if (top && top === bottom) {
    add('y', top)
  } else {
    add('t', top)
    add('b', bottom)
  }
  return made
}

function borderWidths(styles: Styles): (string | null)[] {
  const named = (prefix: string, value: string): string | null => {
    const px = pxOf(value)
    if (px === 1) {
      return prefix
    }
    if (px !== null && [0, 2, 4, 8].includes(px)) {
      return `${prefix}-${px}`
    }
    return px === null ? null : `${prefix}-[${px}px]`
  }
  const values = BORDER_SIDES.map(([prop]) => styles[prop]?.trim())
  if (values[0] && values.every((value) => value === values[0])) {
    return [named('border', values[0])]
  }
  return BORDER_SIDES.flatMap(([, side], at) => {
    const value = values[at]
    return value ? [named(`border-${side}`, value)] : []
  })
}

function color(prefix: string, value: string, setup: TailwindSetup): string | null {
  const flat = value
    .trim()
    .toLowerCase()
    .replace(/\s*,\s*/g, ',')
  const plain = setup.customised.has('color') ? undefined : PLAIN_COLORS[flat]
  if (plain) {
    return `${prefix}-${plain}`
  }
  const raw = bracketed(value)
  // `text-[red]` could be a size, so anything that is not clearly a colour says so.
  const clear = /^\[(?:#|rgb|hsl|oklch|oklab)/
  return raw && `${prefix}-${clear.test(raw) ? raw : raw.replace('[', '[color:')}`
}

function single(
  prop: (typeof SINGLE_PROPS)[number],
  value: string,
  setup: TailwindSetup
): string | null {
  const px = pxOf(value)
  const rootPx = px === null ? null : (px * 16) / setup.remPx
  const raw = bracketed(value)
  switch (prop) {
    case 'gap':
      return spacing('gap', value, setup)
    case 'width':
      return spacing('w', value, setup)
    case 'height':
      return spacing('h', value, setup)
    case 'minHeight':
      return spacing('min-h', value, setup)
    case 'fontSize': {
      const name = setup.customised.has('text') || rootPx === null ? null : FONT_SIZES.get(rootPx)
      return name
        ? `text-${name}`
        : /^[\d.]+(?:px|rem|em|%)$/.test(value)
          ? `text-[${value}]`
          : null
    }
    case 'fontWeight': {
      const name = setup.customised.has('weight') ? undefined : WEIGHTS[value]
      return name ? `font-${name}` : /^\d+$/.test(value) ? `font-[${value}]` : null
    }
    case 'lineHeight':
      return raw && `leading-${raw}`
    case 'letterSpacing':
      return raw && `tracking-${raw}`
    case 'borderRadius': {
      const small = setup.major === null ? [] : (SMALL_RADII[setup.major] ?? [])
      const name =
        setup.customised.has('radius') || rootPx === null
          ? undefined
          : (RADII.get(rootPx) ?? small.find(([size]) => size === rootPx)?.[1])
      return name ?? (raw && `rounded-${raw}`)
    }
    case 'opacity': {
      const percent = Number(value) * 100
      return Number.isInteger(percent) && percent % 5 === 0
        ? `opacity-${percent}`
        : raw && `opacity-${raw}`
    }
    case 'color':
      return color('text', value, setup)
    case 'backgroundColor':
      return color('bg', value, setup)
    case 'borderColor':
      return color('border', value, setup)
    case 'borderStyle':
      return ['solid', 'dashed', 'dotted', 'none'].includes(value) ? `border-${value}` : null
    case 'display':
    case 'flexDirection':
    case 'justifyContent':
    case 'alignItems':
    case 'textAlign':
      return mapCssPropToTailwind(prop, value)
    case 'fontFamily':
    case 'boxShadow':
    case 'transform':
      return null
  }
}

/** The classes that say these styles, or the first property that has no plain class. */
export function tailwindUtilitiesFor(
  styles: Styles,
  setup: TailwindSetup
): { ok: true; utilities: string[] } | { ok: false; property: string } {
  const utilities: string[] = []
  const groups: [string, (string | null)[]][] = [
    ['padding', boxSides('padding', styles, setup)],
    ['margin', boxSides('margin', styles, setup)],
    ['border-width', borderWidths(styles)]
  ]
  for (const prop of SINGLE_PROPS) {
    const value = styles[prop]?.trim()
    if (value) {
      groups.push([prop, [single(prop, value, setup)]])
    }
  }
  for (const [property, made] of groups) {
    for (const utility of made) {
      if (!utility) {
        return { ok: false, property }
      }
      utilities.push(utility)
    }
  }
  return { ok: true, utilities }
}

const SINGLE_PROPS = [
  'display',
  'flexDirection',
  'justifyContent',
  'alignItems',
  'gap',
  'width',
  'height',
  'minHeight',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'lineHeight',
  'letterSpacing',
  'textAlign',
  'color',
  'backgroundColor',
  'opacity',
  'borderStyle',
  'borderColor',
  'borderRadius',
  'boxShadow',
  'transform'
] as const satisfies readonly StyleProp[]
