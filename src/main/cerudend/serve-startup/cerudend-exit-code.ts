import { CerudendBindAddressError } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-bind-address'
import { CerudendBundledRuntimeError } from '../runtime-launch/cerudend-bundled-runtime'
import { CerudendInstanceLockError } from '../instance-lock/cerudend-data-root-privacy'
import { ProfileStateAccessError } from '../../persistence/profile-state/access/profile-state-access-error'
import { CERUDEND_EXIT_CONFIGURATION } from './cerudend-configuration-exit'
import { SINGLE_INSTANCE_ALREADY_RUNNING_EXIT_CODE } from '../../../shared/app-lifecycle/launch/single-instance-exit-code'
import { CERUDEND_EXIT_TERMINALS_NOT_DURABLE } from '../../../shared/remote-runtime/serve-supervisor/serve-supervised-terminal-durability'
import { CerudendTerminalsNotDurableError } from './cerudend-serve-supervision'

export const CERUDEND_EXIT_FAILED = 1

export function resolveCerudendExitCode(error: unknown): number {
  // Supervisors wait for an existing holder instead of abandoning the host.
  if (
    error instanceof CerudendInstanceLockError &&
    error.code === 'cerudend_instance_lock_holder_unverifiable'
  ) {
    return SINGLE_INSTANCE_ALREADY_RUNNING_EXIT_CODE
  }
  if (error instanceof CerudendTerminalsNotDurableError) {
    return CERUDEND_EXIT_TERMINALS_NOT_DURABLE
  }
  return error instanceof CerudendInstanceLockError ||
    error instanceof CerudendBindAddressError ||
    error instanceof CerudendBundledRuntimeError ||
    error instanceof ProfileStateAccessError
    ? CERUDEND_EXIT_CONFIGURATION
    : CERUDEND_EXIT_FAILED
}
