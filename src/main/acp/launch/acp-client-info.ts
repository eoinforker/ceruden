import type { Implementation } from '../generated/acp-protocol.generated'
import type { AcpLaunchSpec } from './acp-launch-contract'

export const CERUDEN_ACP_CLIENT_INFO: Implementation = { name: 'ceruden', version: '1' }

/** The identity initialize sends to a spec's agent. */
export function acpClientInfo(
  spec: Pick<AcpLaunchSpec, 'clientInfo'>,
  fallback: Implementation = CERUDEN_ACP_CLIENT_INFO
): Implementation {
  return spec.clientInfo ?? fallback
}
