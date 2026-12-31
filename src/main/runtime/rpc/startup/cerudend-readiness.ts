import { waitForStartupPhases } from './startup-phase-wait'

/**
 * Startup phases an cerudend host finishes after its first RPC could arrive. A method that needs one
 * declares it (`requires`); the dispatcher waits a bounded time, then refuses retryably. Hosts that
 * never install a readiness (the desktop) have every feature open.
 */
export type CerudendFeature = 'accounts' | 'sessionSearch' | 'orchestration' | 'unshownPlacement'

export const CERUDEND_FEATURES: readonly CerudendFeature[] = [
  'accounts',
  'sessionSearch',
  'orchestration',
  'unshownPlacement'
]

// Long enough to ride out a cold start; short enough that a caller's own retry takes over.
export const CERUDEND_FEATURE_WAIT_MS = 10_000

export class CerudendFeatureReadiness {
  private readonly pending = new Map<CerudendFeature, { opened: Promise<void>; open: () => void }>()

  constructor(closed: readonly CerudendFeature[] = []) {
    for (const feature of closed) {
      let open!: () => void
      const opened = new Promise<void>((resolve) => {
        open = resolve
      })
      this.pending.set(feature, { opened, open })
    }
  }

  isOpen(feature: CerudendFeature): boolean {
    return !this.pending.has(feature)
  }

  open(feature: CerudendFeature): void {
    this.pending.get(feature)?.open()
    this.pending.delete(feature)
  }

  /**
   * 'ready' once every feature is open; 'timeout' if any is still closed after `timeoutMs`;
   * 'aborted' as soon as any signal aborts (the client went away).
   */
  waitFor(
    features: readonly CerudendFeature[],
    timeoutMs: number,
    signals: readonly (AbortSignal | undefined)[] = []
  ): Promise<'ready' | 'timeout' | 'aborted'> {
    const waits = features.flatMap((feature) => this.pending.get(feature)?.opened ?? [])
    return waitForStartupPhases(waits, timeoutMs, signals)
  }
}

// One runtime per cerudend process; the desktop's never installs one, so all features read open.
let current = new CerudendFeatureReadiness()

/** cerudend startup: every feature starts closed and opens where its phase finishes. */
export function installCerudendFeatureReadiness(): CerudendFeatureReadiness {
  current = new CerudendFeatureReadiness(CERUDEND_FEATURES)
  return current
}

export function _resetCerudendFeatureReadinessForTests(): void {
  current = new CerudendFeatureReadiness()
}

/** A method's startup needs: fixed, or read from its parsed params (an agent launch, not a shell). */
export type CerudendFeatureRequirement<P = never> =
  | readonly CerudendFeature[]
  | ((params: P) => readonly CerudendFeature[])

export function resolveCerudendFeatureRequirement<P>(
  requires: CerudendFeatureRequirement<P> | undefined,
  params: P
): readonly CerudendFeature[] {
  return typeof requires === 'function' ? requires(params) : (requires ?? [])
}

/**
 * The wait for a method's required features, or null when nothing is closed, so ungated dispatch
 * keeps its synchronous start. Refuses with the existing retryable `runtime_unavailable`, also when
 * the request or its connection ends while waiting: the handler must never run for a caller that
 * left (a streaming handler's close cleanup would never fire; a retried mutation would run twice).
 */
export function rpcMethodFeatureWait(
  requires: readonly CerudendFeature[],
  signals: readonly (AbortSignal | undefined)[] = [],
  timeoutMs = CERUDEND_FEATURE_WAIT_MS
): Promise<void> | null {
  if (!requires.some((feature) => !current.isOpen(feature))) {
    return null
  }
  return current.waitFor(requires, timeoutMs, signals).then((outcome) => {
    if (outcome !== 'ready') {
      throw new Error('runtime_unavailable')
    }
  })
}

/** Adds `feature` to each method of a family, e.g. every `orchestration.*` method. */
export function requiringCerudendFeature<
  M extends { readonly requires?: CerudendFeatureRequirement<never> }
>(feature: CerudendFeature, methods: readonly M[]): M[] {
  return methods.map((method) => {
    const own = method.requires
    return {
      ...method,
      requires:
        typeof own === 'function'
          ? (params: never) => [...own(params), feature]
          : [...(own ?? []), feature]
    }
  })
}
