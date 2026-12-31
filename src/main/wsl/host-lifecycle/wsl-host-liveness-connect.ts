/** How the WSL host connector hands a connect to liveness. */
import type { WslCerudendConnection } from '../cerudend/wsl-cerudend-connection-types'
import type { WslCerudendConnectIntent } from '../cerudend/wsl-cerudend-connection-status'
import { whileBackgroundFenced } from '../cerudend/wsl-cerudend-connect-stop-fence'

/**
 * A no-boot connect holds a stop fence through its arm, so a terminate heard (or a wsl.exe it
 * killed) after the deploy refuses the arm's reads and watch too (E9). A user connect holds none.
 */
export function connectWslHostLiveness(
  liveness: {
    connect(distro: string, options: WslCerudendConnectIntent): Promise<WslCerudendConnection>
  },
  distro: string,
  options: WslCerudendConnectIntent,
  noBoot: boolean
): Promise<WslCerudendConnection> {
  return noBoot
    ? whileBackgroundFenced(distro, () => liveness.connect(distro, options))
    : liveness.connect(distro, options)
}
