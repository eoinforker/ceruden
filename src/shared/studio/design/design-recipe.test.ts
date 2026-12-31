import { describe, expect, it } from 'vitest'
import { DESIGN_LAYOUTS } from './design-layouts'
import {
  DESIGN_PALETTES,
  dealDesignWall,
  shuffleDesign,
  type DesignPart,
  type DesignRecipe
} from './design-recipe'

const LAYOUT_IDS = DESIGN_LAYOUTS.map(({ id }) => id)

const BASE_RECIPE: DesignRecipe = {
  layout: 'Ledge',
  format: '4:5',
  palette: DESIGN_PALETTES[3],
  typeface: 'grotesk',
  headline: 'Clear hierarchy',
  name: 'idyll',
  intro: 'Say the big thing first.',
  details: 'Issue 01',
  picture: null,
  treatment: 'color',
  zoom: 100,
  offsetX: 50,
  offsetY: 50,
  accentHeadline: false,
  grain: false,
  showGrid: false
}

function lookKey(recipe: DesignRecipe): string {
  return [
    recipe.layout,
    recipe.palette.id,
    recipe.typeface,
    recipe.treatment,
    recipe.accentHeadline ? '1' : '0',
    recipe.grain ? '1' : '0'
  ].join('|')
}

describe('design-recipe', () => {
  it('preserves locked parts across shuffles and dealt walls', () => {
    const locked = new Set<DesignPart>(['layout', 'palette'])
    const single = shuffleDesign(BASE_RECIPE, LAYOUT_IDS, locked)
    expect(single.layout).toBe(BASE_RECIPE.layout)
    expect(single.palette).toEqual(BASE_RECIPE.palette)

    const wall = dealDesignWall(BASE_RECIPE, LAYOUT_IDS, locked, 6)
    expect(wall).toHaveLength(6)
    for (const option of wall) {
      expect(option.layout).toBe(BASE_RECIPE.layout)
      expect(option.palette).toEqual(BASE_RECIPE.palette)
    }
  })

  it('avoids duplicate cards in a dealt wall when unlocked variety exists', () => {
    // Repeat the first card's 6 random draws once to force an immediate collision, then use a deterministic PRNG.
    let calls = 0
    let seed = 0x12345678
    const random = (): number => {
      const idx = calls
      calls += 1
      if (idx < 12) {
        return 0
      }
      seed = (seed + 0x6d2b79f5) | 0
      let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
    }

    const wall = dealDesignWall(BASE_RECIPE, LAYOUT_IDS, new Set(), 12, random)
    expect(wall).toHaveLength(12)
    expect(new Set(wall.map(lookKey)).size).toBe(12)
  })

  it('still returns the requested count when all parts are locked', () => {
    const allLocked = new Set<DesignPart>(['layout', 'palette', 'typeface', 'picture'])
    const wall = dealDesignWall(BASE_RECIPE, LAYOUT_IDS, allLocked, 12)
    expect(wall).toHaveLength(12)
    for (const option of wall) {
      expect(option).toEqual(BASE_RECIPE)
    }
  })
})
