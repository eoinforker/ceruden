import type { NodeRuntimeTarget } from '../../../shared/node-runtime/node-runtime-pin'
import { resolveCerudendDeploymentTargetFacts } from '../install/cerudend-deployment-target'
import { CerudendHostUnsupportedError } from '../../cerudend/diagnostics/cerudend-host-unavailable'
import type { CerudendHostTransport } from '../install/cerudend-host-transport'
import { pinnedRuntimeTargetForHost } from '../install/pinned-runtime-host-target'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

/** Lets a caller that knows the host kind add its own fix; the message is the one SSH shows. */
export class CerudendHostGlibcUnsupportedError extends CerudendHostUnsupportedError {
  constructor(target: string, glibc: string) {
    super(`No Ceruden runtime supports ${target} with glibc ${glibc}.`)
  }
}

export async function resolveCerudendRuntimeTarget(options: {
  conn: CerudendHostTransport
  host: RemoteHostPlatform
  signal?: AbortSignal
  exec?: (command: string) => Promise<string>
}): Promise<NodeRuntimeTarget> {
  const facts = await resolveCerudendDeploymentTargetFacts(options)
  const target = pinnedRuntimeTargetForHost(facts)
  if (!target) {
    const glibc = facts.glibc ? `${facts.glibc.major}.${facts.glibc.minor}` : 'unknown'
    throw new CerudendHostGlibcUnsupportedError(facts.target, glibc)
  }
  return target
}
