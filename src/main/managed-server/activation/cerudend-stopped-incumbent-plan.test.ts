import { describe, expect, it } from 'vitest'
import {
  UNVERIFIABLE_CERUDEND_TERMINAL_CENSUS,
  type CerudendTerminalCensus
} from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-terminal-census'
import { emptyCerudendActivationRecord } from './cerudend-activation-record'
import {
  asksCandidateForLiveDaemons,
  awaitsCandidateDaemonProbe
} from './cerudend-activation-census'
import { planCerudendUpdate, type CerudendUpdateForce } from './cerudend-update-plan'

const record = {
  ...emptyCerudendActivationRecord(),
  active: '0.1.0+old',
  activatedAt: '2026-11-01T00:00:00.000Z'
}
const facts = { protocolVersion: 63, previousProtocolVersions: [61] }

// What the WSL incumbent reader reports once a failed wake left cerudend proven dead (#52171).
const stopped: CerudendTerminalCensus = {
  ...UNVERIFIABLE_CERUDEND_TERMINAL_CENSUS,
  inProcessSessions: 0,
  incumbentStopped: true,
  unansweredBecause: 'cerudend 0.1.0+old is not running and could not be started: boom'
}

function plan(daemons: number[] | undefined, force?: CerudendUpdateForce) {
  return planCerudendUpdate({
    record,
    candidateVersion: '0.1.0+new',
    census: stopped,
    candidateDaemonProtocol: facts,
    ...(daemons ? { hostDaemonProtocols: daemons } : {}),
    ...(force !== undefined ? { force } : {})
  })
}

describe('planning an update past a stopped incumbent', () => {
  it('proceeds without force when the candidate finds no live daemon', () => {
    expect(plan([])).toMatchObject({ action: 'proceed', preservesLiveDaemon: false })
  })

  it('waits, naming the failed start, until the candidate has probed for daemons', () => {
    const decision = plan(undefined)
    expect(decision).toMatchObject({
      action: 'defer',
      code: 'cerudend_update_terminal_census_unavailable'
    })
    expect(decision).not.toHaveProperty('forceable')
    expect('reason' in decision ? decision.reason : '').toContain('could not be started: boom')
  })

  it('offers force past an attachable live daemon and keeps it', () => {
    expect(plan([61])).toMatchObject({
      action: 'defer',
      code: 'cerudend_update_terminal_census_unavailable',
      forceable: true
    })
    // Plain Force (intent force) sends 'live-terminals'; it must pass too, keeping the daemon.
    expect(plan([61], 'live-terminals')).toMatchObject({
      action: 'proceed',
      preservesLiveDaemon: true
    })
    expect(plan([61], true)).toMatchObject({ action: 'proceed', preservesLiveDaemon: true })
  })

  it('never forces past a daemon the candidate cannot attach', () => {
    expect(plan([59], true)).toMatchObject({
      action: 'defer',
      code: 'cerudend_update_strands_live_terminals'
    })
  })

  it('asks the candidate for live daemons and lets that probe clear the first deferral', () => {
    const asks = asksCandidateForLiveDaemons(stopped, undefined)
    expect(asks).toBe(true)
    expect(awaitsCandidateDaemonProbe(stopped, plan(undefined), asks)).toBe(true)
    // An unanswered census that is not a proven-stopped incumbent still defers before any probe.
    const unanswered = { ...UNVERIFIABLE_CERUDEND_TERMINAL_CENSUS }
    expect(asksCandidateForLiveDaemons(unanswered, undefined)).toBe(false)
  })
})
