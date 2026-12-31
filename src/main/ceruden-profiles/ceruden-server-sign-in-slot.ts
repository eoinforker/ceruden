import {
  CERUDEN_ACCOUNT_APPROVE_IN_BROWSER_RUNTIME_CAPABILITY,
  CERUDEN_ACCOUNT_SERVER_SIGN_IN_RUNTIME_CAPABILITY
} from '../../shared/ceruden-account-runtime-capabilities'
import type { CerudenServerSignIn } from './ceruden-server-sign-in'

export type CerudenServerSignInSource = CerudenServerSignIn | (() => Promise<CerudenServerSignIn>)

let installedSource: CerudenServerSignInSource | null = null
let resolvedInstance: CerudenServerSignIn | null = null
let loadingPromise: Promise<CerudenServerSignIn | null> | null = null
let generation = 0

/** One account per host process; the runtime advertises the capability only once installed. */
export function installCerudenServerSignIn(server: CerudenServerSignInSource | null): void {
  generation += 1
  resolvedInstance?.dispose()
  resolvedInstance = typeof server === 'function' ? null : server
  installedSource = server
  loadingPromise = null
}

export function getCerudenServerSignIn(): CerudenServerSignIn | null {
  return resolvedInstance
}

export function resolveCerudenServerSignIn(): Promise<CerudenServerSignIn | null> {
  if (resolvedInstance) {
    return Promise.resolve(resolvedInstance)
  }
  const source = installedSource
  if (!source) {
    return Promise.resolve(null)
  }
  if (typeof source !== 'function') {
    resolvedInstance = source
    return Promise.resolve(source)
  }
  if (!loadingPromise) {
    const loadGeneration = generation
    const loading = source()
      .then((instance) => {
        if (generation !== loadGeneration) {
          instance.dispose()
          return resolvedInstance
        }
        resolvedInstance = instance
        return instance
      })
      .catch((error) => {
        if (loadingPromise === loading) {
          loadingPromise = null
        }
        throw error
      })
    loadingPromise = loading
  }
  return loadingPromise
}

export function hasCerudenServerSignInInstalled(): boolean {
  return installedSource !== null
}

/** Only a host that installed its account sign-in can be signed in by a client. */
export function cerudenAccountRuntimeCapabilities(): string[] {
  return installedSource
    ? [
        CERUDEN_ACCOUNT_SERVER_SIGN_IN_RUNTIME_CAPABILITY,
        CERUDEN_ACCOUNT_APPROVE_IN_BROWSER_RUNTIME_CAPABILITY
      ]
    : []
}
