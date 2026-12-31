// Restart only proven-stopped slots; unverifiable serving state never proves terminal exit.
import { endCerudendLaunchBlockStreaksOn } from '../activation/cerudend-launch-blocked'
import type { KnownRuntimeEnvironment } from '../../../shared/remote-runtime/host-catalog/runtime-environments'
import type { SshTarget } from '../../../shared/remote-runtime/ssh/ssh-types'
import { cerudendBoundPort } from './cerudend-managed-bound-port'
import { managedCerudendSlot } from './cerudend-managed-runtime-context'
import { resolveCerudendRemoteContext } from '../install/cerudend-remote-context'
import type { CerudendHostTransport } from '../install/cerudend-host-transport'
import {
  getManagedCerudendCrashLoopBrake,
  wakeManagedCerudendUnlessCrashLooping
} from './cerudend-managed-crash-loop'
import { getManagedCerudendStartListener } from './cerudend-managed-start-listener'
import { onForgetManagedCerudendAutomaticFailures } from './cerudend-managed-loaded-state'

export type CerudendManagedServing =
  | { state: 'serving' }
  /** Forwards must follow the restarted server's bound port. */
  | { state: 'started'; boundPort: number | null }
  | { state: 'unverifiable'; detail: string }

export type CerudendManagedServingInput = {
  environment: KnownRuntimeEnvironment
  target: SshTarget
  connection: CerudendHostTransport
  remotePort: number
  probe: (environment: KnownRuntimeEnvironment, timeoutMs: number) => Promise<boolean>
  answeredAt?: (environmentId: string) => number | null
}

export const MANAGED_CERUDEND_FENCED_DETAIL =
  'An update, rollback or recovery holds this host; it was not started.'

export const MANAGED_CERUDEND_NOT_ACTIVATED_DETAIL =
  'This host has no activated Ceruden server to start.'

const PROBE_TIMEOUT_MS = 5_000
// Share connect/tunnel verdicts only for the same transport and port; reboots/rebinds need fresh checks.
const VERDICT_REUSE_MS = 5_000
// Recent control-socket pongs prove serving; stop/reboot/rebind closes that socket.
const LIVE_ANSWER_PROOF_MS = 20_000

type ServingTransport = {
  connection: CerudendHostTransport
  generation: number
  remotePort: number
}
// Reconnected transports need fresh checks instead of inheriting dropped-connection failures.
type ServingCheck = ServingTransport & {
  check: Promise<CerudendManagedServing>
  settledAt?: number
}
const checks = new Map<string, ServingCheck>()

function sameTransport(a: ServingTransport, b: ServingTransport): boolean {
  return (
    a.connection === b.connection && a.generation === b.generation && a.remotePort === b.remotePort
  )
}
export function ensureManagedCerudendServing(
  input: CerudendManagedServingInput,
  now: () => number = Date.now
): Promise<CerudendManagedServing> {
  const id = input.environment.id
  const transport: ServingTransport = {
    connection: input.connection,
    generation: input.connection.getConnectGeneration(),
    remotePort: input.remotePort
  }
  const entry = checks.get(id)
  if (
    entry &&
    sameTransport(entry, transport) &&
    (entry.settledAt === undefined || now() - entry.settledAt < VERDICT_REUSE_MS)
  ) {
    return entry.check
  }
  const answeredAt = input.answeredAt?.(id) ?? null
  const answerAge = answeredAt === null ? null : now() - answeredAt
  // Clock rollback must not extend the proof window.
  if (
    answeredAt !== null &&
    answerAge !== null &&
    answerAge >= 0 &&
    answerAge < LIVE_ANSWER_PROOF_MS
  ) {
    getManagedCerudendCrashLoopBrake().noteServing(id, answeredAt)
    endCerudendLaunchBlockStreaksOn(transport.connection)
    return Promise.resolve({ state: 'serving' })
  }
  const next: ServingCheck = { ...transport, check: checkAndStart(input) }
  checks.set(id, next)
  void next.check.then(
    () => {
      next.settledAt = now()
    },
    () => {
      next.settledAt = -Infinity
    }
  )
  return next.check
}

/** An explicit Connect must not reuse a cached verdict from before it. */
export function forgetManagedCerudendServingVerdict(environmentId: string): void {
  checks.delete(environmentId)
}

onForgetManagedCerudendAutomaticFailures((_userDataPath, environmentId) =>
  forgetManagedCerudendServingVerdict(environmentId)
)

async function checkAndStart(input: CerudendManagedServingInput): Promise<CerudendManagedServing> {
  if (await input.probe(input.environment, PROBE_TIMEOUT_MS)) {
    getManagedCerudendCrashLoopBrake().noteServing(input.environment.id)
    endCerudendLaunchBlockStreaksOn(input.connection)
    return { state: 'serving' }
  }
  let starting = false
  // Braked hosts publish why they were not started.
  const braked = getManagedCerudendCrashLoopBrake().engaged(input.environment.id)
  const serving = await wakeIfStopped(input, () => {
    starting = true
    getManagedCerudendStartListener()?.starting(input.target)
  })
  if (starting || braked) {
    getManagedCerudendStartListener()?.settled(input.target, input.environment.id, serving)
  }
  return serving
}

async function wakeIfStopped(
  input: CerudendManagedServingInput,
  onStarting: () => void
): Promise<CerudendManagedServing> {
  const label = input.target.label
  try {
    const context = await resolveCerudendRemoteContext(input.target, input.connection)
    const wake = await wakeManagedCerudendUnlessCrashLooping(
      input.environment.id,
      label,
      managedCerudendSlot(context, input.remotePort),
      onStarting
    )
    if (wake.outcome === 'crash-loop') {
      return { state: 'unverifiable', detail: wake.detail }
    }
    if (wake.outcome === 'started') {
      const idle = wake.readiness.health?.previousIdleStop
      const cause = idle
        ? `it had stopped after idling at ${idle.stoppedAt}`
        : 'it had stopped without an idle-stop record (crash, signal or host restart)'
      console.info(`[ssh] Started the managed Ceruden server on ${label}; ${cause}.`)
      return { state: 'started', boundPort: cerudendBoundPort(wake.readiness) }
    }
    // A live unanswered process may still be starting; never restart it.
    if (wake.outcome === 'serving') {
      // A live PID alone does not prove the server answers.
      if (await input.probe(input.environment, PROBE_TIMEOUT_MS)) {
        getManagedCerudendCrashLoopBrake().noteServing(input.environment.id)
        endCerudendLaunchBlockStreaksOn(input.connection)
        return { state: 'serving' }
      }
      const detail = 'This host’s Ceruden server process is live but is not answering.'
      console.warn(`[ssh] The managed Ceruden server on ${label} is not answering: ${detail}`)
      return { state: 'unverifiable', detail }
    }
    const detail = wake.outcome === 'recovery-refused' ? wake.reason : wakeRefusal(wake.outcome)
    console.warn(`[ssh] The managed Ceruden server on ${label} is not answering: ${detail}`)
    return { state: 'unverifiable', detail }
  } catch (error) {
    console.warn(`[ssh] Could not start the managed Ceruden server on ${label}:`, error)
    return { state: 'unverifiable', detail: error instanceof Error ? error.message : String(error) }
  }
}

function wakeRefusal(outcome: 'not-activated' | 'unverifiable' | 'fenced'): string {
  switch (outcome) {
    case 'fenced':
      return MANAGED_CERUDEND_FENCED_DETAIL
    case 'not-activated':
      return MANAGED_CERUDEND_NOT_ACTIVATED_DETAIL
    case 'unverifiable':
      return 'Whether the server process is still running could not be proven, so it was not started.'
  }
}
