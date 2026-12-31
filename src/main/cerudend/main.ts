import {
  claimHostMallocTunables,
  dropInheritedCerudenIdentityEnv,
  withHostProcessBootstrap
} from '../ipc/pty/host-env/host-process-bootstrap'
import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import process from 'node:process'
import {
  CERUDEND_VERSION,
  CERUDEND_VERSION_FILENAME
} from '../../shared/remote-runtime/cerudend-distribution/cerudend-artifacts'
import { installSiblingDir } from '../../shared/runtime/install-sibling-require'
import { main } from './serve-startup/cerudend-command-startup'
import { resolveCerudendExitCode } from './serve-startup/cerudend-exit-code'
import { reserveServeStdoutForReadiness } from '../server/serve-stdout-boundary'
import {
  evaluateCerudendNativePreflightReport,
  runCerudendNativePreflightVerdict
} from './native-runtime/cerudend-native-preflight'
import {
  CERUDEND_PROFILE_PREFLIGHT_FLAG,
  CERUDEND_STARTUP_PREFLIGHT_FLAG
} from '../../shared/remote-runtime/cerudend-distribution/cerudend-profile-preflight'
import { onNodePtyLoadFailure } from '../providers/pty/node-pty-load-failure'
import {
  confirmBundledCerudendStartupQualified,
  discardBundledCerudendStartupQualification,
  forgetBundledCerudendStartupQualification,
  preflightBundledCerudendStartup,
  runCerudendProfilePreflight
} from './runtime-launch/cerudend-profile-preflight'
import { assertCerudendServerRuntime } from './runtime-launch/cerudend-bundled-runtime'
import {
  formatCerudendNativePreflightReport,
  CERUDEND_NATIVE_PREFLIGHT_FLAG
} from '../../shared/remote-runtime/cerudend-distribution/cerudend-native-preflight-report'
import {
  CERUDEND_CANCEL_MANAGED_STOP_FLAG,
  CERUDEND_COMPLETE_MANAGED_STOP_FLAG
} from '../../shared/remote-runtime/cerudend-lifecycle/cerudend-stop-request'
import {
  CERUDEND_WINDOWS_BREAKAWAY_CONTRACT,
  WINDOWS_BREAKAWAY_LAUNCH_FLAG
} from '../../shared/remote-runtime/cerudend-lifecycle/windows-breakaway-launch'
import { runWindowsBreakawayLaunchIfRequested } from './runtime-launch/windows-breakaway-launcher'
import { parseArgs } from './serve-startup/cerudend-command-arguments'
import { CERUDEND_RECLAIM_STALE_LOCK_FLAG } from '../../shared/remote-runtime/cerudend-lifecycle/cerudend-stale-lock-reclaim'
import { installFatalSignalListenerGuard } from '../crash-reporting/fatal-signal-listener-guard'
import { probeRustPtyHostReadiness } from '../pty/rust-pty-host/rust-pty-binary-path'
import { CERUDEND_STARTUP_FAILURE_PREFIX } from '../../shared/remote-runtime/cerudend-lifecycle/cerudend-startup-failure'

function bootstrapCerudendHostProcess(): void {
  // Claim malloc tunables and clear inherited pane/agent identity before any mode can spawn.
  withHostProcessBootstrap('cerudend-main', (host) => {
    claimHostMallocTunables(host)
    dropInheritedCerudenIdentityEnv(host)
  })
}

// A fatal V8 trap must crash, never spin on a JS fault-signal listener.
installFatalSignalListenerGuard()
bootstrapCerudendHostProcess()

function failStartup(error: unknown): void {
  console.error(CERUDEND_STARTUP_FAILURE_PREFIX, error)
  // Distinguish configuration refusals so supervisors cannot restart-spin on them.
  process.exit(resolveCerudendExitCode(error))
}

// A resolved plain-Node module graph proves the build guard; skip probes, ports and data-root locks.
if (process.argv.includes('--cerudend-smoke-load-check')) {
  // Activation loads lazily at startup; load it here so the guard still covers its graph.
  void import('../backend/core-runtime-activation').then(() => process.exit(0), failStartup)
} else if (process.argv[2] === '--cerudend-structured-provider-load-check') {
  // One-shot launch and stop commands must skip server startup and preflights.
  void import('./native-runtime/cerudend-structured-provider-smoke')
    .then(({ smokeLoadCerudendStructuredProviders }) => smokeLoadCerudendStructuredProviders())
    .then(() => process.exit(0))
    .catch(failStartup)
} else if (process.argv[2] === WINDOWS_BREAKAWAY_LAUNCH_FLAG) {
  runWindowsBreakawayLaunchIfRequested(CERUDEND_WINDOWS_BREAKAWAY_CONTRACT, process.argv)
} else if (
  process.argv[2] === CERUDEND_COMPLETE_MANAGED_STOP_FLAG ||
  process.argv[2] === CERUDEND_CANCEL_MANAGED_STOP_FLAG
) {
  void import('./host-lifecycle/managed-stop/cerudend-managed-stop-command').then(
    ({ runCerudendManagedStopCommandAndExit }) =>
      runCerudendManagedStopCommandAndExit(process.argv.slice(2))
  )
} else if (process.argv[2] === CERUDEND_RECLAIM_STALE_LOCK_FLAG) {
  void import('./instance-lock/cerudend-stale-lock-reclaim').then(
    ({ runCerudendStaleLockReclaimCommandAndExit }) =>
      runCerudendStaleLockReclaimCommandAndExit(process.argv.slice(2))
  )
} else {
  startCerudendProcess()
}

async function readCerudendCliVersion(): Promise<string> {
  try {
    const raw = (
      await readFile(
        join(installSiblingDir(dirname(__filename)), CERUDEND_VERSION_FILENAME),
        'utf8'
      )
    ).trim()
    if (raw) {
      return raw
    }
  } catch {
    // Fall back to the compiled version constant when `.version` is absent (dev runs).
  }
  return CERUDEND_VERSION
}

function startCerudendProcess(): void {
  try {
    const argv = process.argv.slice(2)
    if ((argv.includes('--version') || argv.includes('-v')) && parseArgs(argv).version) {
      void readCerudendCliVersion().then((version) => {
        process.stdout.write(`${version}\n`)
        process.exit(0)
      }, failStartup)
      return
    }
    if ((argv.includes('--help') || argv.includes('-h')) && parseArgs(argv).help) {
      void main(argv).catch(failStartup)
      return
    }
    assertCerudendServerRuntime()
    const flag = process.argv[2]
    if (flag === CERUDEND_NATIVE_PREFLIGHT_FLAG && process.argv.length === 3) {
      void evaluateCerudendNativePreflightReport()
        .then(({ status, reason }) => {
          const report = formatCerudendNativePreflightReport(status, reason)
          process.stdout.write(`${report}\n`, () => process.exit(0))
        })
        .catch(failStartup)
    } else if (
      (flag === CERUDEND_STARTUP_PREFLIGHT_FLAG && process.argv.length === 4) ||
      (flag === CERUDEND_PROFILE_PREFLIGHT_FLAG &&
        (process.argv.length === 4 || process.argv.length === 5))
    ) {
      void runCerudendProfilePreflight(process.argv[3], {
        nativeFeatures: flag === CERUDEND_PROFILE_PREFLIGHT_FLAG,
        servedUserDataPath: process.argv[4]
      })
        // The owner reads EOF; lingering native handles must not keep this probe alive.
        .then(() => process.stdout.write('', () => process.exit(0)))
        .catch(failStartup)
    } else {
      // Stdout is the readiness API; send incidental diagnostics to stderr.
      reserveServeStdoutForReadiness()
      void preflightBundledCerudendStartup()
        .then(async (qualified) => {
          onNodePtyLoadFailure(() => void discardBundledCerudendStartupQualification())
          // Probe before deferred node-pty loading can crash this process; skip when a slot already
          // qualified on this unchanged host or the Rust ceruden-terminal-host binary passes its probe.
          const rustPtyHost = qualified ? 'ready' : await probeRustPtyHostReadiness()
          if (
            runCerudendNativePreflightVerdict({
              qualified: rustPtyHost === 'ready',
              rustPtyHost
            }) !== 'ok'
          ) {
            forgetBundledCerudendStartupQualification()
          }
          return main()
        })
        .then(confirmBundledCerudendStartupQualified)
        .catch(failStartup)
    }
  } catch (error) {
    failStartup(error)
  }
}
