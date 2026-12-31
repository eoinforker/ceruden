// @ceruden-isolated-worker -- vi.mock stands in for every deploy step before the ready answer.
// A WSL connect that ends ready launched nothing of its own (an admission served the running
// server), yet it proves the host serves: an earlier run of launch refusals there is over.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  endCerudendLaunchBlockStreak,
  cerudendLaunchBlockStreakKey,
  retryCerudendLaunchBlock,
  setCerudendLaunchBlockClockForTests
} from '../../managed-server/activation/cerudend-launch-blocked'
import type { CerudendHostTransport } from '../../managed-server/install/cerudend-host-transport'
import type { WslDistroHolder } from '../discovery/wsl-distro-holder-types'
import { deployAndLaunchWslCerudend } from './wsl-cerudend-deploy'

vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getVersion: () => '1.0.0', getPath: () => '/tmp/ceruden-user-data' })
}))
vi.mock('./wsl-cerudend-held-context', () => ({
  holdWslDistroWithContext: async () => ({
    context: { activationRecord: { active: '0.1.0+aa01' }, serverTarget: {} },
    connectState: null,
    launchIdentity: { holder: 'adopted', linuxUser: null, defaultLinuxUser: null }
  })
}))
vi.mock('../../managed-server/lifecycle/cerudend-managed-runtime-context', async (original) => ({
  ...(await original<object>()),
  managedCerudendSlot: () => ({})
}))
vi.mock('./wsl-cerudend-connect-state-snapshot', () => ({
  wslCerudendConnectStateHints: () => ({ instanceLock: () => undefined })
}))
vi.mock('../../managed-server/activation/cerudend-activation-recovery', () => ({
  recoverInterruptedCerudendActivation: async () => ({ outcome: 'none' })
}))
vi.mock('./wsl-cerudend-instance-adoption', () => ({
  adoptUnrecordedWslCerudend: async () => ({ outcome: 'none' })
}))
vi.mock('./wsl-cerudend-install-refusal', () => ({ refuseUninstalled: async () => {} }))
vi.mock('../../cerudend/artifact-slots/cerudend-artifact-materializer', () => ({
  materializeCerudendArtifact: async () => '/tmp/cerudend'
}))
vi.mock('../../managed-server/install/remote-versioned-install', async (original) => ({
  ...(await original<object>()),
  readLocalFullVersion: () => '0.1.0+aa01'
}))
vi.mock('../../persistence/moving-wsl-projects/orchestration/wsl-move-running-moves', () => ({
  isWslMoveUnderwayOnHost: () => false
}))
vi.mock('./wsl-cerudend-active-probe', async (original) => ({
  ...(await original<object>()),
  readWslCerudendPid: async () => 42
}))
// The admission serves the running server through the deploy's own ready answer.
vi.mock('./wsl-cerudend-update-admission', async (original) => ({
  ...(await original<object>()),
  admitWslCerudendLaunch: async (
    _admission: unknown,
    _name: string,
    readyLaunch: (serving: { fullVersion: string; readiness: object }) => Promise<object>
  ) => readyLaunch({ fullVersion: '0.1.0+aa01', readiness: {} })
}))

const transport = {
  getTarget: () => ({ kind: 'wsl', id: 'wsl:Ubuntu', distro: 'Ubuntu', label: 'Ubuntu' })
}
// oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked steps only name the target.
const conn = transport as unknown as CerudendHostTransport
const key = cerudendLaunchBlockStreakKey(
  conn,
  '/home/u/.ceruden-remote/.cerudend-activation-transaction'
)
let clockMs = 0

beforeEach(() => {
  clockMs = 0
  setCerudendLaunchBlockClockForTests(() => clockMs)
})

afterEach(() => {
  setCerudendLaunchBlockClockForTests(null)
  endCerudendLaunchBlockStreak(key)
})

describe('a WSL connect that ends ready', () => {
  it('ends the host’s run of launch refusals', async () => {
    expect(retryCerudendLaunchBlock(key, 'M1')).toBe(true)
    clockMs += 40_000
    expect(retryCerudendLaunchBlock(key, 'M1')).toBe(true)
    const launch = await deployAndLaunchWslCerudend('Ubuntu', {
      // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: an adopted holder is never released.
      holder: {} as WslDistroHolder,
      createTransport: () => conn,
      readRegistryId: async () => null
    })
    expect(launch).toMatchObject({ outcome: 'ready', pid: 42 })
    // Without the reset this third refusal, 40 s after the first, would surface.
    expect(retryCerudendLaunchBlock(key, 'M1')).toBe(true)
  })
})
