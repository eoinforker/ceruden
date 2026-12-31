import { NODE_RUNTIME_PIN } from '../../node-runtime/node-runtime-pin'
import type { CerudendPreflightRuntimeIdentity } from './cerudend-profile-preflight'

/** What a Node slot's candidate must report: the pinned runtime, never a host Node. */
export const CERUDEND_NODE_RUNTIME_IDENTITY: CerudendPreflightRuntimeIdentity = {
  runtime: 'node',
  runtimeVersion: NODE_RUNTIME_PIN.version
}
