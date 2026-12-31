import { hostMallocTunablesLaunchEnv } from '../../memory/host-malloc-tunables'
import type { CerudendHostTransport } from '../../managed-server/install/cerudend-host-transport'

/** An older slot would leak GLIBC_TUNABLES to user shells, so only this build's own slot gets it. */
export function withOwnBuildLaunchEnv<T extends CerudendHostTransport>(
  conn: T,
  ownBuildVersion: () => string | null
): T {
  const cerudendLaunchEnv: CerudendHostTransport['cerudendLaunchEnv'] = async (launch) => [
    ...((await conn.cerudendLaunchEnv?.(launch)) ?? []),
    ...(launch.fullVersion === ownBuildVersion() ? hostMallocTunablesLaunchEnv() : [])
  ]
  // Delegate rather than spread so prototype methods survive; #private fields would still need explicit forwarding.
  return Object.create(conn, { cerudendLaunchEnv: { value: cerudendLaunchEnv } })
}
