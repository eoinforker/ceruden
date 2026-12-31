import { isWslHostCerudendProcess } from '../../wsl/filesystem/wsl-guest-windows-drive-path'

/** WSL hosts hold a per-distro memory budget; a retire there costs the next scan ~1.5x on a big history. */
export const WSL_HOST_SESSION_SCANNER_IDLE_TIMEOUT_MS = 3 * 60_000
/** Behind the fast window, retire the scanner quickly once initial history reads finish. */
export const FAST_WINDOW_SESSION_SCANNER_IDLE_TIMEOUT_MS = 10_000

/** Non-WSL hosts keep the 5-minute default so active scans stay warm while idle hosts still retire. */
export function cerudendSessionScannerIdleTimeoutMs(
  isWslHost: () => boolean = isWslHostCerudendProcess,
  behindFastWindow = false
): number | null {
  if (behindFastWindow) {
    return FAST_WINDOW_SESSION_SCANNER_IDLE_TIMEOUT_MS
  }
  return isWslHost() ? WSL_HOST_SESSION_SCANNER_IDLE_TIMEOUT_MS : null
}

/** Loads the scanner spawn module only when this host overrides its idle timeout. */
export async function applyCerudendSessionScannerIdleTimeout(
  behindFastWindow = false
): Promise<void> {
  const timeoutMs = cerudendSessionScannerIdleTimeoutMs(undefined, behindFastWindow)
  if (timeoutMs !== null) {
    const { setAiVaultServiceIdleTimeoutMs } =
      await import('../../ai-vault/scan-service/session-scanner-service-spawn')
    setAiVaultServiceIdleTimeoutMs(timeoutMs)
  }
}
