import type { ServeReadiness } from '../../server/serve-readiness'
import type { CerudendManagedStopContext } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-stop-request'

export type CerudendOptions = {
  port?: number
  json?: boolean
  noPairing?: boolean
  pairingAddress?: string
  /** Request a mobile-scoped pairing offer and terminal QR. */
  mobilePairing?: boolean
  grantDesktopControl?: boolean
  /** Print only the ephemeral-VM recipe line. */
  recipeJson?: boolean
  projectRoot?: string
  bind?: string
  /** Accept clients from public addresses, not only localhost, LAN and Tailscale. */
  allowPublic?: boolean
  /** Refuse public addresses even when grandfathered or otherwise accepted. */
  refusePublic?: boolean
  /** Slots have no browser client; ceru serve supplies the installed app client. */
  webClientRoot?: string
  /** Stop when stdin closes: the window that started this server is gone. */
  stopWithOwner?: boolean
}

export type CerudendHandle = {
  readiness: ServeReadiness
  managedStop: CerudendManagedStopContext
  stop(): Promise<void>
}
