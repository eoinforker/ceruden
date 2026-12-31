export const DEFAULT_PET_ID = 'fox'

export const BUNDLED_PET_IDS = [DEFAULT_PET_ID, 'snow-fox', 'owl', 'frog'] as const

export type BundledPetId = (typeof BUNDLED_PET_IDS)[number]

export function isBundledPetId(id: string | undefined): boolean {
  return BUNDLED_PET_IDS.some((known) => known === id)
}
