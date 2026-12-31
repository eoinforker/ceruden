export type DesignTypeface = 'grotesk' | 'serif' | 'mono'
export type DesignTreatment = 'color' | 'mono' | 'duotone' | 'halftone'
export type DesignPalette = { id: string; paper: string; ink: string; accent: string }

export type DesignRecipe = {
  layout: string
  format: string
  palette: DesignPalette
  typeface: DesignTypeface
  headline: string
  name: string
  intro: string
  details: string
  /** A data: URL, so a design stays one self-contained document. */
  picture: string | null
  treatment: DesignTreatment
  zoom: number
  offsetX: number
  offsetY: number
  accentHeadline: boolean
  grain: boolean
  showGrid: boolean
}

export type DesignPart = 'layout' | 'palette' | 'typeface' | 'picture'

export const DESIGN_FORMATS: readonly { id: string; width: number; height: number }[] = [
  { id: 'A4', width: 1080, height: 1527 },
  { id: '4:5', width: 1080, height: 1350 },
  { id: '1:1', width: 1080, height: 1080 },
  { id: '16:9', width: 1600, height: 900 }
]

export const DESIGN_PALETTES: readonly DesignPalette[] = [
  { id: 'paper', paper: '#ffffff', ink: '#0e0e0e', accent: '#e4371f' },
  { id: 'coal', paper: '#111214', ink: '#f6f3ea', accent: '#ff5a2b' },
  { id: 'cerulean', paper: '#17a0df', ink: '#04202f', accent: '#f6f3ea' },
  { id: 'bone', paper: '#efe9dc', ink: '#17251d', accent: '#1f6b4a' },
  { id: 'signal', paper: '#dc2a1e', ink: '#fff4ec', accent: '#ffc2ce' },
  { id: 'cobalt', paper: '#1c3fe0', ink: '#ffffff', accent: '#d9f34b' },
  { id: 'citron', paper: '#dcf24a', ink: '#14160a', accent: '#3b2bd6' },
  { id: 'blossom', paper: '#f4b6c6', ink: '#3a0a16', accent: '#d6261c' },
  { id: 'plum', paper: '#2b1a35', ink: '#f3e3ff', accent: '#d8ff52' },
  { id: 'moss', paper: '#7f9144', ink: '#10160a', accent: '#f5efd9' },
  { id: 'clay', paper: '#c9623a', ink: '#1f0c05', accent: '#ffe9c9' },
  { id: 'fog', paper: '#dfe3e6', ink: '#1b2430', accent: '#2f6df0' }
]

export const DESIGN_TYPEFACES: readonly DesignTypeface[] = ['grotesk', 'serif', 'mono']
export const DESIGN_TREATMENTS: readonly DesignTreatment[] = [
  'color',
  'mono',
  'duotone',
  'halftone'
]

const pick = <T>(items: readonly T[], random: () => number): T =>
  items[Math.min(items.length - 1, Math.floor(random() * items.length))]

const pickOther = <T>(
  items: readonly T[],
  current: (item: T) => boolean,
  random: () => number
): T => {
  const others = items.filter((item) => !current(item))
  return pick(others.length > 0 ? others : items, random)
}

/** A new look for the same words. Locked parts stay as they are. */
export function shuffleDesign(
  recipe: DesignRecipe,
  layoutIds: readonly string[],
  locked: ReadonlySet<DesignPart>,
  random: () => number = Math.random
): DesignRecipe {
  const next = { ...recipe }
  if (!locked.has('layout')) {
    next.layout = pickOther(layoutIds, (id) => id === recipe.layout, random)
  }
  if (!locked.has('palette')) {
    next.palette = pickOther(DESIGN_PALETTES, ({ id }) => id === recipe.palette.id, random)
    next.accentHeadline = random() < 0.35
    next.grain = random() < 0.3
  }
  if (!locked.has('typeface')) {
    next.typeface = random() < 0.6 ? 'grotesk' : pick(DESIGN_TYPEFACES, random)
  }
  if (!locked.has('picture')) {
    next.treatment = pick(DESIGN_TREATMENTS, random)
  }
  return next
}

const WALL_DEDUPE_ATTEMPTS = 12

function designLookKey(recipe: DesignRecipe): string {
  return [
    recipe.layout,
    recipe.palette.id,
    recipe.typeface,
    recipe.treatment,
    recipe.accentHeadline ? '1' : '0',
    recipe.grain ? '1' : '0'
  ].join('|')
}

/** Deals a wall of looks, avoiding repeats while unlocked parts still have variety. */
export function dealDesignWall(
  recipe: DesignRecipe,
  layoutIds: readonly string[],
  locked: ReadonlySet<DesignPart>,
  count: number,
  random: () => number = Math.random
): DesignRecipe[] {
  const seen = new Set<string>()
  const options: DesignRecipe[] = []
  for (let index = 0; index < count; index++) {
    let candidate = shuffleDesign(recipe, layoutIds, locked, random)
    for (
      let attempt = 1;
      attempt < WALL_DEDUPE_ATTEMPTS && seen.has(designLookKey(candidate));
      attempt++
    ) {
      candidate = shuffleDesign(recipe, layoutIds, locked, random)
    }
    seen.add(designLookKey(candidate))
    options.push(candidate)
  }
  return options
}
