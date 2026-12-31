import { join } from 'node:path'
import { prepareCerudendSecretStore } from '../host-runtime/cerudend-host-adapters'
import type { CerudendSecretStore } from './cerudend-secret-store'

export async function prepareCerudendSecretStoreAndMigrate(
  userDataPath: string,
  store?: CerudendSecretStore
): Promise<void> {
  const { getSecretStore } = await import('../../../shared/secure-storage/secret-store')
  const { reportSecretProtectionGap } = await import('../../host/secret-protection-report')
  const { migratePlaintextCredentials, cerudendCredentialRoot } =
    await import('./cerudend-plaintext-credential-migration')
  // Keep sealing keys outside disposable CERUDEN_USER_DATA roots.
  const keyDir = cerudendCredentialRoot()
  const ready = store
    ? await store.prepare({ keyDir, userDataPath })
    : await prepareCerudendSecretStore(keyDir, userDataPath)
  if (ready) {
    await migratePlaintextCredentials(getSecretStore())
  }
  reportSecretProtectionGap({ dataFile: join(userDataPath, 'ceruden-data.json') })
}
