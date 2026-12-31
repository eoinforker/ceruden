import { useHostDescriptor } from '../../host-descriptors/host-descriptor-store'
import type { HostDisplaySource } from '../../host-descriptors/use-host-display'
import { computerShape, type ComputerShape } from './computer-shape'

/** What the computer says it is now, or last said while it was connected. */
export function useComputerShape(host: HostDisplaySource): ComputerShape {
  const live = useHostDescriptor(host.id)
  return live
    ? computerShape(live.machine, live.platform)
    : computerShape(host.lastKnownHostMachine, host.lastKnownHostPlatform)
}
