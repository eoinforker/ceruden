import { startCerudend } from '../host-runtime/cerudend-entry'
import process from 'node:process'
import { CERUDEND_MANAGED_ACTIVATION_ROOT_ENV } from '../../../shared/remote-runtime/serve-supervisor/cerudend-managed-launch-env'
import { CERUDEN_SERVE_SUPERVISED_ENV } from '../../../shared/remote-runtime/serve-supervisor/serve-supervised-terminal-durability'
import { resolveCerudendInstallRoot, resolveUserDataPath } from '../host-runtime/cerudend-app-paths'
import { configureCerudendRemoteUpdaterForLaunch } from '../updates/cerudend-remote-updater-eligibility'
import { CERUDEND_USAGE, parseArgs } from './cerudend-command-arguments'
import {
  installCerudendShutdownSignals,
  type CerudendShutdownTrigger
} from '../host-lifecycle/cerudend-lifecycle'
import { installCerudendProcessErrorGuards } from '../host-lifecycle/cerudend-process-error-guards'
import { installCerudendStopRequestListeners } from '../host-lifecycle/managed-stop/cerudend-stop-request-listener'
import { prepareCerudendManagedStop } from '../host-lifecycle/managed-stop/cerudend-managed-stop-admission'
import { CERUDEND_MANAGED_STOP_PREPARE_DEADLINE_MS } from '../host-lifecycle/managed-stop/cerudend-stop-deadlines'
import { stopWithOwner } from '../host-lifecycle/cerudend-owner-stdin'
import { stopCerudendAfterStartup } from '../host-lifecycle/cerudend-stop-after-startup'
import { takeCerudendSupervisorChannel } from '../host-lifecycle/cerudend-supervisor-channel'
import { bindCerudendIdleShutdown } from '../host-lifecycle/idle-exit/cerudend-managed-idle-exit-host'

export type CerudendLaunch = {
  /** A supervisor that performs cutovers holds this server's IPC channel. */
  supervisorOwned: boolean
  installRoot: string
  getShutdownTrigger: () => CerudendShutdownTrigger | null
}

const defaultBeforeStart = (launch: CerudendLaunch): Promise<unknown> =>
  configureCerudendRemoteUpdaterForLaunch(
    {
      platform: process.platform,
      arch: process.arch,
      supervisorOwned: launch.supervisorOwned,
      supervised: process.env[CERUDEN_SERVE_SUPERVISED_ENV] === '1',
      managed: Boolean(process.env[CERUDEND_MANAGED_ACTIVATION_ROOT_ENV])
    },
    {
      userDataPath: resolveUserDataPath(),
      installRoot: launch.installRoot,
      getShutdownTrigger: launch.getShutdownTrigger
    }
  )

let beforeStart: ((launch: CerudendLaunch) => Promise<unknown>) | null = defaultBeforeStart

/** Runs once before the runtime starts, so RPC never serves without it. */
export function setCerudendBeforeStartHook(hook: typeof beforeStart): void {
  beforeStart = hook
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<void> {
  const options = parseArgs(argv)
  if (options.help) {
    console.log(CERUDEND_USAGE)
    return
  }
  // A supervised child must be stoppable by its supervisor before it can take the profile.
  const supervisor = takeCerudendSupervisorChannel()
  if (supervisor.owned && !process.connected) {
    console.error('cerudend: the supervisor is already gone; not starting')
    process.exit(1)
  }
  await supervisor.armed().catch((error: unknown) => {
    console.error(`cerudend: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(1)
  })
  const installRoot = resolveCerudendInstallRoot()
  let shutdownTrigger: CerudendShutdownTrigger | null = null
  await beforeStart?.({
    supervisorOwned: supervisor.owned,
    installRoot,
    getShutdownTrigger: () => shutdownTrigger
  }).catch((error: unknown) => {
    console.warn('[cerudend] A launch hook failed; starting without it', error)
  })
  // Fire-and-forget startup work can reject before its first await completes.
  installCerudendProcessErrorGuards(() => shutdownTrigger)
  const startup = startCerudend(options)
  const requestShutdown = installCerudendShutdownSignals(() => stopCerudendAfterStartup(startup))
  shutdownTrigger = requestShutdown
  if (options.stopWithOwner) {
    stopWithOwner(requestShutdown)
  }
  const handle = await startup
  // Stop requests must name the runtime/instance established by startup.
  installCerudendStopRequestListeners(
    (managedStop) =>
      requestShutdown(
        'stop request',
        undefined,
        0,
        managedStop
          ? {
              run: (signal) =>
                prepareCerudendManagedStop(managedStop, undefined, undefined, undefined, signal),
              deadlineMs: CERUDEND_MANAGED_STOP_PREPARE_DEADLINE_MS
            }
          : undefined
      ),
    {
      installRoot,
      managedStop: handle.managedStop
    }
  )
  bindCerudendIdleShutdown(requestShutdown)
}
