import type { SecretAtRestProtection } from '../../shared/secure-storage/secret-at-rest-protection'
import type { CloudComputerProvider } from '../../shared/cloud-computer/cloud-computer'
import { createEncryptedApiKeyFileStore } from '../credentials/encrypted-api-key-file-store'
import { boatKeyProtection, clearBoatKey, readBoatKey, saveBoatKey } from './boat-key-store'

type KeyStoreHandle = {
  save: (key: string) => Promise<void>
  clear: () => Promise<void>
  protection: () => Promise<SecretAtRestProtection | null>
  read: () => Promise<string | null>
}

const cerudenCloudStore = createEncryptedApiKeyFileStore({
  fileName: 'ceruden-cloud-session.enc',
  envelopePrefix: 'ceruden-cloud-session:v1:',
  providerLabel: 'Ceruden Cloud',
  logScope: 'cloud-computer'
})

const instaboxStore = createEncryptedApiKeyFileStore({
  fileName: 'instabox-api-key.enc',
  envelopePrefix: 'ceruden-instabox-api-key:v1:',
  providerLabel: 'InstaBox',
  logScope: 'cloud-computer'
})

const exeStore = createEncryptedApiKeyFileStore({
  fileName: 'exe-api-key.enc',
  envelopePrefix: 'ceruden-exe-api-key:v1:',
  providerLabel: 'exe.dev',
  logScope: 'cloud-computer'
})

const cloudflareStore = createEncryptedApiKeyFileStore({
  fileName: 'cloudflare-sandbox-key.enc',
  envelopePrefix: 'ceruden-cloudflare-sandbox-key:v1:',
  providerLabel: 'Cloudflare Sandbox',
  logScope: 'cloud-computer'
})

const STORES: Record<CloudComputerProvider, KeyStoreHandle> = {
  'ceruden-cloud': cerudenCloudStore,
  boat: {
    save: saveBoatKey,
    clear: clearBoatKey,
    protection: boatKeyProtection,
    read: readBoatKey
  },
  instabox: instaboxStore,
  exe: exeStore,
  cloudflare: cloudflareStore
}

export function saveProviderKey(provider: CloudComputerProvider, key: string): Promise<void> {
  return STORES[provider].save(key)
}

export function clearProviderKey(provider: CloudComputerProvider): Promise<void> {
  return STORES[provider].clear()
}

export function providerKeyProtection(
  provider: CloudComputerProvider
): Promise<SecretAtRestProtection | null> {
  return STORES[provider].protection()
}

/** The provider key, or null when none is saved; throws when saved but unreadable. */
export function readProviderKey(provider: CloudComputerProvider): Promise<string | null> {
  return STORES[provider].read()
}
