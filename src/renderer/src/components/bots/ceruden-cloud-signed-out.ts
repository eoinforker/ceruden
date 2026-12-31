// Whether a bot's Ceruden Cloud features wait on this window's Ceruden sign-in.
import { useAppStore } from '@/store'
import { useAppStoreKey } from '@/store/use-app-store-keys'
import { useBotHostConnectorStatus } from '@/lib/bot-catalog'
import { cerudenCloudNeedsSignIn } from '../../../../shared/bots/host-ceruden-sign-in'
import type { CerudenProfileAuthStatus } from '../../../../shared/ceruden-profiles/ceruden-profiles'
import {
  LOCAL_EXECUTION_HOST_ID,
  type ExecutionHostId
} from '../../../../shared/execution-host/execution-host'

function signedOut(status: CerudenProfileAuthStatus | null): boolean {
  return (
    status?.state === 'local' ||
    status?.state === 'reconnect-required' ||
    status?.state === 'unconfigured'
  )
}

/** False only once this build is known to have no Ceruden Cloud to sign in to. */
export function useCerudenCloudOffered(): boolean {
  return useAppStoreKey(
    'cerudenProfileAuthStatus',
    (cerudenProfileAuthStatus) => cerudenProfileAuthStatus?.state !== 'unconfigured'
  )
}

/** `useCerudenCloudSignedOut` for code outside React. */
export function readCerudenCloudSignedOut(
  hostId: ExecutionHostId = LOCAL_EXECUTION_HOST_ID
): boolean {
  return (
    hostId === LOCAL_EXECUTION_HOST_ID && signedOut(useAppStore.getState().cerudenProfileAuthStatus)
  )
}

/**
 * Whether Ceruden Cloud features of `hostId`'s bots wait on this window's sign-in. Only this computer's:
 * Sign in here signs in this desktop, never a paired server.
 */
export function useCerudenCloudSignedOut(
  hostId: ExecutionHostId = LOCAL_EXECUTION_HOST_ID
): boolean {
  return useAppStoreKey(
    'cerudenProfileAuthStatus',
    (cerudenProfileAuthStatus) =>
      hostId === LOCAL_EXECUTION_HOST_ID && signedOut(cerudenProfileAuthStatus)
  )
}

/**
 * Whether this computer's bots wait on its Ceruden sign-in: signed out, or signed in with a sign-in Ceruden
 * Cloud refuses (its bots.list connector status), which only signing in again fixes.
 */
export function useCerudenCloudNeedsSignIn(): boolean {
  const signedOut = useCerudenCloudSignedOut(LOCAL_EXECUTION_HOST_ID)
  const connector = useBotHostConnectorStatus(LOCAL_EXECUTION_HOST_ID)
  return signedOut || cerudenCloudNeedsSignIn(connector)
}
