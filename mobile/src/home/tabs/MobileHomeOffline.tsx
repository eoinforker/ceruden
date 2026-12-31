import { MobileOfflineState } from '../../components/feedback/MobileStateView'
import { useForceReconnect } from '../../transport/connection/host-client-hooks'
import type { MobileHomeData } from '../use-mobile-home-data'

/** A Home tab while no paired computer answers: names the one it waits for and tries again on request. */
export function MobileHomeOffline(props: { data: Pick<MobileHomeData, 'sortedHosts'> }) {
  const forceReconnect = useForceReconnect()
  const hosts = props.data.sortedHosts
  return (
    <MobileOfflineState
      hostName={hosts.length === 1 ? hosts[0]?.name : null}
      onReconnect={
        forceReconnect ? () => hosts.forEach((host) => void forceReconnect(host.id)) : null
      }
    />
  )
}
