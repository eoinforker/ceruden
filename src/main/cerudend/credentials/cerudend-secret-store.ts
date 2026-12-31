// Always report available to prevent plaintext fallback; throw on seal/unseal when the key is unavailable.
import type { SecretStore } from '../../../shared/secure-storage/secret-store'
import { sweepStaleRecordStaging } from './cerudend-secret-key-record'
import {
  cerudendSecretStatePath,
  resolveState,
  type CerudendSecretStorePrepareOptions,
  type StoreState
} from './cerudend-secret-key-resolution'
import { openCerudendSecret, sealCerudendSecret } from './cerudend-secret-sealing'
import { describeCerudendHostKeyGap } from './cerudend-secret-protection-gap'

export type CerudendSecretStore = SecretStore & {
  prepare(options: CerudendSecretStorePrepareOptions): Promise<boolean>
}

export function createCerudendSecretStore(
  log: (message: string) => void = (message) => console.warn(message)
): CerudendSecretStore {
  let state: StoreState = { kind: 'pending' }
  const readyKey = (): Buffer => {
    if (state.kind === 'ready') {
      return state.key
    }
    throw new Error(
      state.kind === 'unavailable'
        ? state.message
        : 'cerudend_secret_store_not_prepared — the headless secret store has not loaded its key yet'
    )
  }
  return {
    isEncryptionAvailable: () => state.kind !== 'plaintext',
    encryptString: (plainText) => sealCerudendSecret(readyKey(), plainText),
    decryptString: (cipher) => openCerudendSecret(readyKey(), cipher),
    describeProtectionGap: () => {
      switch (state.kind) {
        case 'ready':
          return state.gap
        case 'unavailable':
          return state.message
        case 'plaintext':
          return state.reason
        case 'pending':
          return "Ceruden's headless server has not loaded its credential key yet."
      }
    },
    describeSealing: () => {
      switch (state.kind) {
        case 'ready':
          return { kind: 'host-key', warning: state.gap ?? describeCerudendHostKeyGap(false) }
        case 'unavailable':
          return { kind: 'none', reason: state.message }
        case 'plaintext':
          return { kind: 'none', reason: state.reason }
        case 'pending':
          return {
            kind: 'none',
            reason: "Ceruden's headless server has not loaded its credential key yet."
          }
      }
    },
    async prepare(next) {
      sweepStaleRecordStaging(cerudendSecretStatePath(next))
      state = await resolveState(next, log)
      return state.kind === 'ready'
    }
  }
}
