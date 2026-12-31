import foxUrl from '../../../../shared/bot-mascots/F1.webp?url'
import snowFoxUrl from '../../../../shared/bot-mascots/K2.webp?url'
import owlUrl from '../../../../shared/bot-mascots/I1.webp?url'
import frogUrl from '../../../../shared/bot-mascots/R3.webp?url'
import { translate } from '@/i18n/i18n'
import { DEFAULT_PET_ID, isBundledPetId, type BundledPetId } from './pet-model-ids'

export { isBundledPetId }

export type BundledPet = {
  id: BundledPetId
  label: string
  url: string
}

export const BUNDLED_PETS: readonly BundledPet[] = [
  {
    id: DEFAULT_PET_ID,
    get label() {
      return translate('pet.names.fox', 'Fox')
    },
    url: foxUrl
  },
  {
    id: 'snow-fox',
    get label() {
      return translate('pet.names.snowFox', 'Snow fox')
    },
    url: snowFoxUrl
  },
  {
    id: 'owl',
    get label() {
      return translate('pet.names.owl', 'Owl')
    },
    url: owlUrl
  },
  {
    id: 'frog',
    get label() {
      return translate('pet.names.frog', 'Frog')
    },
    url: frogUrl
  }
]

export const BUNDLED_PET: BundledPet = BUNDLED_PETS[0]

export function findBundledPet(id: string | undefined): BundledPet | undefined {
  return BUNDLED_PETS.find((s) => s.id === id)
}
