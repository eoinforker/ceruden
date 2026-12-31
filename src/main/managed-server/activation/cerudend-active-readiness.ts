import { endCerudendLaunchBlockStreaksOn } from './cerudend-launch-blocked'
import {
  evaluateCerudendActivation,
  type CerudendActivationExpectation
} from './cerudend-activation-gate'
import {
  cerudendLivenessProbeCommand,
  parseCerudendLiveness,
  type CerudendLaunchSpec,
  type CerudendReadinessParse
} from '../install/cerudend-remote-launch'
import {
  execCerudendRemote,
  launchCerudendAndAwaitReadiness,
  type CerudendRemoteExecTarget
} from '../install/cerudend-remote-runtime-control'
import {
  parseCerudendReadinessWaitOutput,
  readCerudendReadinessNowCommand
} from '../install/cerudend-remote-readiness-wait'
import type { ServeReadiness } from '../../server/serve-readiness'
import { withCerudendLogTail } from '../install/cerudend-remote-log-tail'
import type { RemoteHostPlatform } from '../../ssh/remote-host/ssh-remote-platform'

type CerudendReadinessFailureVerdict = 'exited' | 'unverifiable' | 'rejected'

export class CerudendActiveReadinessError extends Error {
  constructor(
    readonly verdict: CerudendReadinessFailureVerdict,
    message: string
  ) {
    super(message)
    this.name = 'CerudendActiveReadinessError'
  }
}

/** A launched cerudend that did not publish acceptable readiness; inspection failures stay the base error. */
export class CerudendLaunchReadinessError extends CerudendActiveReadinessError {
  constructor(
    verdict: CerudendReadinessFailureVerdict,
    message: string,
    /** A setup deferral code, when the host proved why the launch failed. */
    readonly code?: string
  ) {
    super(verdict, message)
    this.name = 'CerudendLaunchReadinessError'
  }
}

function gatedReadiness(
  parsed: CerudendReadinessParse,
  expectation: CerudendActivationExpectation,
  label: string
): ServeReadiness {
  const readiness = parsed.state === 'ready' ? parsed.readiness : null
  const verdict = evaluateCerudendActivation(readiness, expectation)
  if (verdict.decision === 'reject') {
    throw new CerudendActiveReadinessError(
      'rejected',
      `${label} failed its readiness check: ${verdict.reason}`
    )
  }
  if (!readiness) {
    throw new CerudendActiveReadinessError(
      'rejected',
      `${label} passed activation without a readiness payload.`
    )
  }
  const coverage = cerudendDaemonCoverageRefusal(readiness)
  if (coverage) {
    throw new CerudendActiveReadinessError('rejected', `${label} ${coverage}`)
  }
  return readiness
}

/** Require PTY self-test coverage, or handshake on platforms that cannot spawn-probe. Older slots without coverage metadata retain the identity-only gate. */
function cerudendDaemonCoverageRefusal(readiness: ServeReadiness): string | null {
  const health = readiness.health
  const coverage = health?.terminalDaemon?.selfTest?.coverage
  if (!health || coverage === undefined || coverage === 'pty-spawn') {
    return null
  }
  if (coverage === 'handshake' && health.platform === 'win32') {
    return null
  }
  return (
    `reported terminal-daemon coverage '${String(coverage)}', which does not prove a PTY can ` +
    `be created on ${health.platform}.`
  )
}

export async function probeActiveCerudendReadiness(
  target: CerudendRemoteExecTarget & { remoteInstallDir: string },
  expectation: CerudendActivationExpectation
): Promise<ServeReadiness> {
  assertActiveCerudendLive(
    await execCerudendRemote(
      target,
      cerudendLivenessProbeCommand(target.host, target.remoteInstallDir)
    ),
    expectation
  )
  const readiness = activeCerudendReadinessFromOutput(
    target.host,
    await execCerudendRemote(
      target,
      readCerudendReadinessNowCommand(target.host, target.remoteInstallDir)
    ),
    expectation
  )
  // The active slot is live and ready: an earlier run of launch refusals on this host is over.
  endCerudendLaunchBlockStreaksOn(target.conn)
  return readiness
}

/** Throws unless the liveness probe's answer proves the active slot's process is running. */
export function assertActiveCerudendLive(
  livenessOutput: string,
  expectation: CerudendActivationExpectation
): void {
  const liveness = parseCerudendLiveness(livenessOutput)
  if (liveness === 'DEAD') {
    throw new CerudendActiveReadinessError(
      'exited',
      `cerudend ${expectation.fullVersion} is recorded active but its process has exited.`
    )
  }
  if (liveness === 'NEVER_LAUNCHED') {
    throw new CerudendActiveReadinessError(
      'exited',
      `cerudend ${expectation.fullVersion} is recorded active but was never started from its install directory.`
    )
  }
  if (liveness !== 'LIVE') {
    throw new CerudendActiveReadinessError(
      'unverifiable',
      `cerudend ${expectation.fullVersion} process state is unverifiable.`
    )
  }
}

export function activeCerudendReadinessFromOutput(
  host: RemoteHostPlatform,
  readinessOutput: string,
  expectation: CerudendActivationExpectation
): ServeReadiness {
  return gatedReadiness(
    parseCerudendReadinessWaitOutput(host, readinessOutput),
    expectation,
    'The active cerudend'
  )
}

/** Accept recovery/rollback launches only when they prove the expected build. */
export async function launchCerudendSlotAndAwaitReadiness(
  target: CerudendRemoteExecTarget & {
    readinessTimeoutMs?: number
    sleep?: (ms: number) => Promise<void>
  },
  spec: CerudendLaunchSpec,
  expectation: CerudendActivationExpectation
): Promise<ServeReadiness> {
  const parsed = await launchCerudendAndAwaitReadiness(target, spec)
  try {
    return gatedReadiness(parsed, expectation, `cerudend ${spec.fullVersion}`)
  } catch (error) {
    if (!(error instanceof CerudendActiveReadinessError)) {
      throw error
    }
    const message = await withCerudendLogTail(target, spec.remoteInstallDir, error.message)
    throw new CerudendLaunchReadinessError(error.verdict, message)
  }
}
