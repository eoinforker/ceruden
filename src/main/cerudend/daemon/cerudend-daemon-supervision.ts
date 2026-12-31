// Detached terminal daemons must outlive cerudend; shutting them down here would kill terminals on restart.
import {
  disconnectDaemon,
  daemonOwnsFreshPersistentPtys,
  readDaemonPidRecord
} from '../../daemon/providers/lifecycle/daemon-provider-state'
import { initDaemonPtyProvider } from '../../daemon/providers/lifecycle/daemon-provider-init'
import { WINDOWS_DAEMON_STARTUP_TIMEOUT_MS } from '../../daemon/launch/daemon-launched-child-spawn'
import { resolveTerminalSpawnAdmissionMode } from '../../daemon/admission/terminal-spawn-admission-mode'
import { errorMessage } from '../../../shared/errors/error-message'
import {
  CerudendTerminalsNotDurableError,
  takeCerudendServeSupervision
} from '../serve-startup/cerudend-serve-supervision'

type CerudendDaemonStartup =
  | { state: 'live'; pid: number | null }
  | { state: 'degraded'; reason: string }
  | { state: 'unavailable'; reason: string }

/** Serve without a daemon only when unsupervised; never claim terminal persistence without one. */
export async function startCerudendDaemon(
  platform: NodeJS.Platform = process.platform
): Promise<CerudendDaemonStartup> {
  // Taken before the daemon launches so neither it nor its terminals pass it on.
  const supervised = takeCerudendServeSupervision()
  // Daemons must survive SSH logout; macOS GUI-session retirement would kill their terminals.
  const policy = {
    macosLoginSessionWatch: false,
    spawnAdmission: resolveTerminalSpawnAdmissionMode(),
    // First Windows execution of uploaded Node/conpty may exceed 10 seconds under antivirus.
    ...(platform === 'win32' ? { startupTimeoutMs: WINDOWS_DAEMON_STARTUP_TIMEOUT_MS } : {})
  }
  try {
    await initDaemonPtyProvider(undefined, policy).catch((error: unknown) => {
      // Retry a cold-start miss once: managed activation refuses daemonless candidates.
      console.warn(
        `[cerudend] The terminal daemon did not start (${errorMessage(error)}); retrying`
      )
      return initDaemonPtyProvider(undefined, policy)
    })
  } catch (error) {
    const reason = errorMessage(error)
    if (supervised) {
      throw new CerudendTerminalsNotDurableError(reason)
    }
    console.error(
      `[cerudend] The terminal daemon did not start: ${reason}\n` +
        '[cerudend] Terminals will run in-process and WILL NOT survive an cerudend restart.'
    )
    return { state: 'unavailable', reason }
  }
  if (!daemonOwnsFreshPersistentPtys()) {
    const reason = 'daemon adopted in degraded mode; fresh terminals run on the local provider'
    console.warn(
      `[cerudend] ${reason}. Existing daemon sessions keep working, but new terminals will not ` +
        'survive an cerudend restart until the daemon is restarted.'
    )
    return { state: 'degraded', reason }
  }
  return { state: 'live', pid: readDaemonPidRecord()?.pid ?? null }
}

/** Disconnect only: shutdown would kill the daemon and its surviving PTYs. */
export async function stopCerudendDaemon(): Promise<void> {
  await disconnectDaemon()
}
