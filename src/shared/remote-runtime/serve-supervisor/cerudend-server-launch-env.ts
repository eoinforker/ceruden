import { CERUDEND_IDLE_TIMEOUT_ENV } from '../cerudend-lifecycle/cerudend-idle-exit-env'
import { CERUDEND_MANAGED_ACTIVATION_ROOT_ENV } from './cerudend-managed-launch-env'

/** WSL-host launch marker; SSH guests and WSLg retain their original PATH. */
export const CERUDEND_WSL_HOST_ENV = 'CERUDEN_WSL_CERUDEND_HOST'

/** Desktop-provided registry ID; guests cannot read it themselves. */
export const CERUDEND_WSL_DISTRO_GUID_ENV = 'CERUDEN_WSL_DISTRO_GUID'

/** The AppImage file `ceru serve` runs from: cerudend's slot has no Electron, so its browser helper launches this. */
export const CERUDEN_SERVE_APPIMAGE_ENV = 'CERUDEN_SERVE_APPIMAGE'

/**
 * What a client puts in a server's launch env. A user's own `cerudend` started from one of the
 * server's shells is not that server, so every pane scrubs these.
 */
export const CERUDEND_SERVER_LAUNCH_ENV_KEYS = [
  // Not client-managed.
  CERUDEND_MANAGED_ACTIVATION_ROOT_ENV,
  // Keeps the default idle window.
  CERUDEND_IDLE_TIMEOUT_ENV,
  // Not a WSL host: no migration capabilities, no /mnt/c refusal, no account-push wait.
  CERUDEND_WSL_HOST_ENV,
  CERUDEND_WSL_DISTRO_GUID_ENV,
  // A user's own cerudend must look up its own installed app.
  CERUDEN_SERVE_APPIMAGE_ENV
] as const
