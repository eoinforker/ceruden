import { resolveEnvironment } from '../../../shared/remote-runtime/host-store/runtime-environment-store'
import type { CerudendManagedServing } from './cerudend-managed-serving'
import { verifyManagedTunnelServing } from './cerudend-managed-tunnel'

/** Return unverifiable on failures rather than throwing. */
export function verifyCerudendManagedServing(
  userDataPath: string,
  selector: string
): Promise<CerudendManagedServing> {
  return Promise.resolve()
    .then(async () => verifyManagedTunnelServing(await resolveEnvironment(userDataPath, selector)))
    .catch((error: unknown) => ({ state: 'unverifiable', detail: String(error) }))
}
