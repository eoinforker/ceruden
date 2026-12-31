// No files move: prove rewritten paths identify the same objects before fencing anything.
import { CERUDEND_MIGRATION_LOCAL_WSL_SOURCE_RUNTIME_CAPABILITY } from '../../../../shared/remote-runtime/protocol/cerudend-runtime-capabilities'

export type WslMoveHostReadiness = 'ready' | 'update-host'

/** Older host templates must update before accepting WSL-source moves. */
export function wslMoveHostReadiness(capabilities: readonly string[]): WslMoveHostReadiness {
  return capabilities.includes(CERUDEND_MIGRATION_LOCAL_WSL_SOURCE_RUNTIME_CAPABILITY)
    ? 'ready'
    : 'update-host'
}
