import process from 'node:process'
import { setFlagsFromString } from 'node:v8'
import { installFatalSignalListenerGuard } from '../../crash-reporting/fatal-signal-listener-guard'
import { stripElectronJsFlagsFromExecArgv } from '../../worker-threads/strip-electron-js-flags'
import { stripInternalCompileCacheEnv } from '../../worker-threads/worker-compile-cache-env'
import { dropE2eSpawnLogOutsideE2e } from '../testing/e2e-spawn-log-env'
import { clearWindowsStdHandleInheritance } from '../windows-startup/windows-std-handle-inheritance'
import { installWindowsIsolatedSpawner } from '../windows-startup/windows-isolated-spawner'
import { ignoreInheritedWslHostsGateState } from '../../../shared/remote-runtime/wsl-hosts/wsl-host-internal-gate'
import { installNativeSha256Digest } from '../native-sha256'
import { resolveCerudendExitCode } from '../../cerudend/serve-startup/cerudend-exit-code'
import { captureCrashOpsError, installLazyCrashOpsHooks } from '../../crash-ops/lazy-crash-hooks'

function bootstrapFastWindowEngine(): void {
  // Drop immediately so child CLIs, terminals, and full desktop launches never inherit Node mode.
  delete process.env.ELECTRON_RUN_AS_NODE
  // Deterministic quiet-time compaction handles heap shrinking; V8's delayed MemoryReducer burns
  // ~0.5-0.7s of idle CPU across marking threads 10-20s later for ~0 MB RSS reduction.
  try {
    setFlagsFromString('--no-memory-reducer')
  } catch {
    // Ignore if a runtime build does not recognize the flag.
  }

  installFatalSignalListenerGuard()
  installLazyCrashOpsHooks('fast-window-engine')
  stripElectronJsFlagsFromExecArgv()
  stripInternalCompileCacheEnv()
  dropE2eSpawnLogOutsideE2e()
  clearWindowsStdHandleInheritance()
  installWindowsIsolatedSpawner()
  ignoreInheritedWslHostsGateState()
  installNativeSha256Digest()

  void import('./fast-window-engine-runtime')
    .then(({ runFastWindowHeadlessEngine }) => runFastWindowHeadlessEngine())
    .catch((error: unknown) => {
      console.error('[fast-window-engine] Startup failed:', error)
      void captureCrashOpsError('fast-window-engine', 'uncaughtException', error).finally(() => {
        process.exit(resolveCerudendExitCode(error))
      })
    })
}

bootstrapFastWindowEngine()
