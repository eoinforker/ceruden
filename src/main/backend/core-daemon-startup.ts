import type { BackendServiceCleanup } from './service-composition'
import type { createCerudendStartupTiming } from '../cerudend/diagnostics/cerudend-startup-timing'
import type { Store } from '../persistence/loading-store/store'
import { installCerudendDaemonProviderRelayRoute } from '../cerudend/host-runtime/cerudend-runtime-attachments'
import { shouldDeferDesktopDaemonStartup } from '../startup/pty-startup/daemon-startup-probes'
import { registerDeferredDaemonProviderInitializer } from '../daemon/providers/lifecycle/daemon-provider-state'

export async function prepareBackendDaemon(
  loginEnvironment: Promise<unknown>,
  timed: ReturnType<typeof createCerudendStartupTiming>['time'],
  registerCleanup: (cleanup: BackendServiceCleanup) => void
) {
  const { startCerudendDaemon, stopCerudendDaemon } =
    await import('../cerudend/daemon/cerudend-daemon-supervision')
  // The daemon and its PTYs inherit the adopted login env and nothing later startup writes, so it
  // spawns as soon as that lands, alongside imports, stores and hooks. Rejects only when supervised.
  const daemonStartup = loginEnvironment.then(() => timed('daemon', () => startCerudendDaemon()))
  // Observed now: an early abort may never reach the await below.
  void daemonStartup.catch(() => {})
  // Registered first, so it runs last (cleanups run in reverse) and covers an import that throws
  // mid-spawn. It disconnects without killing daemon PTYs that must survive restart, after an
  // in-flight spawn settles; a failed one leaves only the disconnect to do.
  registerCleanup(() => daemonStartup.catch(() => {}).then(() => stopCerudendDaemon()))
  return { ready: daemonStartup }
}

/** Behind the fast window, defer spawning daemon-entry until first terminal demand when idle. */
export async function attachBackendDaemonRelayAfterStore(args: {
  behindFastWindow: boolean
  daemonStartup: Promise<unknown>
  store: Store
  loginEnvironment: Promise<unknown>
  timed: ReturnType<typeof createCerudendStartupTiming>['time']
  registerCleanup: (cleanup: BackendServiceCleanup) => void
}): Promise<{ ready: Promise<unknown> }> {
  if (!args.behindFastWindow) {
    installCerudendDaemonProviderRelayRoute(args.daemonStartup, args.store)
    return { ready: args.daemonStartup }
  }
  const defer = await shouldDeferDesktopDaemonStartup({
    isServeMode: false,
    store: args.store,
    hasRetainedCodexPane: false
  })
  if (!defer) {
    const { ready } = await prepareBackendDaemon(
      args.loginEnvironment,
      args.timed,
      args.registerCleanup
    )
    installCerudendDaemonProviderRelayRoute(ready, args.store)
    return { ready }
  }
  const { startCerudendDaemon, stopCerudendDaemon } =
    await import('../cerudend/daemon/cerudend-daemon-supervision')
  let started: Promise<unknown> | null = null
  args.registerCleanup(() =>
    started ? started.catch(() => {}).then(() => stopCerudendDaemon()) : undefined
  )
  registerDeferredDaemonProviderInitializer(async () => {
    if (!started) {
      const pending = args.loginEnvironment.then(() => startCerudendDaemon())
      started = pending
      void pending.catch(() => {
        if (started === pending) {
          started = null
        }
      })
    }
    await started
  })
  return { ready: Promise.resolve() }
}
