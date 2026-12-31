import { hostname } from 'node:os'
import type { CerudenSignInServer } from '../../shared/bots/host-ceruden-sign-in'

/** This host's name for its signed-out copy when it is a headless Ceruden server (`ceru serve`, cerudend),
 *  as `ceru auth login` names it; null on a computer with Ceruden's window. */
export function cerudenSignInServer(runtime: {
  servesWithoutWindow(): boolean
}): CerudenSignInServer {
  return runtime.servesWithoutWindow() ? hostname().slice(0, 256) : null
}
