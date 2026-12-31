import { errorMessage } from '../../../shared/errors/error-message'
import { RemoteRuntimeClientError } from '../../../shared/remote-runtime/remote-runtime-client-error'
import { CerudendHostUnsupportedError } from '../../cerudend/diagnostics/cerudend-host-unavailable'
import {
  WslDistroNotRunningError,
  WslCerudendLaunchDeferredError
} from '../cerudend/wsl-cerudend-connection-errors'
import {
  CerudendManagedIdentityError,
  CerudendManagedPairingRejectedError
} from '../../managed-server/lifecycle/cerudend-managed-tunnel-identity'
import { CerudendManagedPairingRepairFailedError } from '../../managed-server/lifecycle/cerudend-managed-pairing-repair-failure'
import { cerudendLaunchBlockedCause } from '../../managed-server/activation/cerudend-launch-blocked'

/**
 * Liveness keeps reconnecting a running host whose connect failed, so a call that met the failure
 * reads as "not reachable yet" and retries instead of dead-ending its pane. Final: a deferred update,
 * unsupported distro or identity/pairing refusal (they wait on the user) and a no-boot refusal (E9).
 */
export function retryableConnectFailure(distro: string, error: unknown): unknown {
  if (
    error instanceof WslCerudendLaunchDeferredError ||
    error instanceof CerudendHostUnsupportedError ||
    error instanceof WslDistroNotRunningError ||
    // A foreign or unpaired server, or a failed re-pair, needs the user (as on the SSH tunnel path);
    // retrying would run a full deploy per pane until the deadline.
    error instanceof CerudendManagedIdentityError ||
    error instanceof CerudendManagedPairingRejectedError ||
    error instanceof CerudendManagedPairingRepairFailedError ||
    // A launch check that won't clear by itself (or repeated past the limit) needs the user too.
    cerudendLaunchBlockedCause(error)?.retry === false
  ) {
    return error
  }
  return notReachableYet(distro, errorMessage(error))
}

/** Liveness is still deciding whether the distro stopped: a pane attaching now retries, never boots. */
export function settlingConnectFailure(distro: string): RemoteRuntimeClientError {
  return notReachableYet(distro, 'it is still settling after its server exited')
}

function notReachableYet(distro: string, reason: string): RemoteRuntimeClientError {
  return new RemoteRuntimeClientError(
    'remote_runtime_unavailable',
    // Why this wording: subscriptions cross IPC as a message, and renderers match this phrase.
    `Could not connect to the remote Ceruden runtime in ${distro} yet: ${reason}`
  )
}

/** A `.catch` handler that rethrows a connect failure in its retryable-or-final form. */
export function rethrowRetryable(distro: string): (error: unknown) => never {
  return (error) => {
    throw retryableConnectFailure(distro, error)
  }
}
