import { describe, expect, it } from 'vitest'
import type { CerudendTerminalCensus } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-terminal-census'
import { emptyCerudendActivationRecord } from '../activation/cerudend-activation-record'
import { CURRENT_CERUDEND_DAEMON_PROTOCOL } from '../activation/cerudend-daemon-protocol-crossing'
import { planCerudendUpdate } from '../activation/cerudend-update-plan'
import { managedCerudendUpdateForce } from './cerudend-managed-update-decision'

// What a released cerudend answers when its daemon never started: no session or in-process count.
const OLDER_SERVER_UNCOUNTED: CerudendTerminalCensus = {
  liveSessions: null,
  startedSinceActivation: null,
  daemonProtocolVersion: null,
  answered: true
}

function planWith(force: ReturnType<typeof managedCerudendUpdateForce>) {
  return planCerudendUpdate({
    record: { ...emptyCerudendActivationRecord(), active: 'v1' },
    candidateVersion: 'v2',
    census: OLDER_SERVER_UNCOUNTED,
    candidateDaemonProtocol: CURRENT_CERUDEND_DAEMON_PROTOCOL,
    // The candidate proved no daemon alive: the only terminals left run inside cerudend.
    hostDaemonProtocols: [],
    force
  })
}

describe('managedCerudendUpdateForce', () => {
  it('keeps a bare force (CLI --force) deferring over an uncounted census', () => {
    const force = managedCerudendUpdateForce({ force: true })
    expect(force).toBe('live-terminals')
    expect(planWith(force)).toMatchObject({ action: 'defer', forceable: true })
  })

  it('lets a confirmed force (CLI --force --yes) pass once no daemon is alive', () => {
    const force = managedCerudendUpdateForce({ force: true, endInProcessTerminals: true })
    expect(force).toBe(true)
    expect(planWith(force)).toMatchObject({ action: 'proceed', preservesLiveDaemon: false })
  })

  it('ignores the confirmation without force', () => {
    expect(managedCerudendUpdateForce({ force: false, endInProcessTerminals: true })).toBe(false)
    expect(managedCerudendUpdateForce({ endInProcessTerminals: true })).toBeUndefined()
  })

  it('keeps the desktop Update anyway levels', () => {
    expect(
      managedCerudendUpdateForce({
        force: true,
        pastLiveTerminals: { incumbentVersion: 'v1', uncounted: true }
      })
    ).toBe(true)
    expect(managedCerudendUpdateForce({ pastLiveTerminals: { incumbentVersion: 'v1' } })).toBe(
      'live-terminals'
    )
  })
})
