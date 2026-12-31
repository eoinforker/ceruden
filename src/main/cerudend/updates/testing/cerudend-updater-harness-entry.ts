// Proof-rig entry only, never built into a release: the server entry plus the updater wiring that
// production startup does not have yet. P12 moves this registration into the real entry.
import process from 'node:process'
import { CERUDEND_MANAGED_ACTIVATION_ROOT_ENV } from '../../../../shared/remote-runtime/serve-supervisor/cerudend-managed-launch-env'
import { resolveUserDataPath } from '../../host-runtime/cerudend-app-paths'
import { setCerudendBeforeStartHook } from '../../serve-startup/cerudend-command-startup'
import { configureCerudendRemoteUpdaterForLaunch } from '../cerudend-remote-updater-eligibility'

setCerudendBeforeStartHook((launch) =>
  configureCerudendRemoteUpdaterForLaunch(
    {
      platform: process.platform,
      arch: process.arch,
      supervisorOwned: launch.supervisorOwned,
      managed: Boolean(process.env[CERUDEND_MANAGED_ACTIVATION_ROOT_ENV])
    },
    {
      userDataPath: resolveUserDataPath(),
      installRoot: launch.installRoot,
      getShutdownTrigger: launch.getShutdownTrigger
    }
  )
)
// After the registration: the entry starts the server as it loads.
void import('../../main')
