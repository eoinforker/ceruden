import { createEncryptedApiKeyFileStore } from '../credentials/encrypted-api-key-file-store'

const store = createEncryptedApiKeyFileStore({
  fileName: 'boat-api-key.enc',
  envelopePrefix: 'ceruden-boat-api-key:v1:',
  providerLabel: 'Boat',
  logScope: 'cloud-computer'
})

export const saveBoatKey = store.save
export const hasBoatKey = store.has
export const clearBoatKey = store.clear
export const boatKeyProtection = store.protection
/** The key, or null when none is saved; throws when it's saved but can't be decrypted. */
export const readBoatKey = store.read
