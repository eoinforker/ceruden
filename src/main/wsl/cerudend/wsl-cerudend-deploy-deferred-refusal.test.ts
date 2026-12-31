// @ceruden-isolated-worker -- vi.mock stands in for the deploy's hold, recovery, install and update steps.
// #72806 QA: an update deferred over an incumbent the slot guard refused keeps that refusal, so the
// deferred connect's error carries it and liveness holds instead of relaunching.
import { expect, it, vi } from 'vitest'
import type { CerudendHostTransport } from '../../managed-server/install/cerudend-host-transport'
import type { WslDistroHolder } from '../discovery/wsl-distro-holder-types'
import { CerudendLaunchBlockedError } from '../../managed-server/activation/cerudend-launch-blocked'
import { UNVERIFIABLE_CERUDEND_TERMINAL_CENSUS } from '../../../shared/remote-runtime/cerudend-lifecycle/cerudend-terminal-census'
import { deployAndLaunchWslCerudend } from './wsl-cerudend-deploy'

vi.mock('../../../shared/app-lifecycle/app-environment', () => ({
  getAppEnvironment: () => ({ getVersion: () => '1.0.0', getPath: () => '/tmp' })
}))
vi.mock('./wsl-cerudend-held-context', () => ({
  holdWslDistroWithContext: async () => ({
    context: { activationRecord: { active: '0.1.0+old' }, serverTarget: {} },
    connectState: null,
    launchIdentity: { holder: 'adopted', linuxUser: null, defaultLinuxUser: null }
  })
}))
vi.mock('../../managed-server/lifecycle/cerudend-managed-runtime-context', async (original) => ({
  ...(await original<object>()),
  managedCerudendSlot: () => ({})
}))
vi.mock('./wsl-cerudend-connect-state-snapshot', () => ({
  wslCerudendConnectStateHints: () => ({ instanceLock: () => undefined, deployPreRead: () => ({}) })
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
  readLocalFullVersion: () => '0.1.0+new'
}))
vi.mock('../../persistence/moving-wsl-projects/orchestration/wsl-move-running-moves', () => ({
  isWslMoveUnderwayOnHost: () => false
}))
vi.mock('./wsl-cerudend-one-fence-deploy', () => ({
  deployWslCerudendWithOneFence: async () => ({
    deployed: {
      outcome: 'installed-not-activated',
      code: 'cerudend_update_terminal_census_unavailable',
      reason: 'deferred',
      fullVersion: '0.1.0+new'
    },
    woken: false
  })
}))
vi.mock('./wsl-cerudend-failed-install-removal', () => ({
  removeFailedFreshWslCerudendInstall: async () => {}
}))
vi.mock('./wsl-cerudend-update-admission', () => ({
  admitWslCerudendLaunch: async (args: { record: object }) => args.record,
  readRestoredWslCerudendRecord: async () => null,
  recordWslCerudendUpdateFailure: () => {},
  wslCerudendDeferralFailure: () => null,
  wslCerudendDeployPolicy: () => ({}),
  wslCerudendDeferredUpdate: async () => ({
    candidateVersion: '0.1.0+new',
    code: 'cerudend_update_terminal_census_unavailable',
    reason: 'deferred',
    forceable: true
  })
}))

it('carries the refused incumbent onto the deferred launch', async () => {
  const s2 = new CerudendLaunchBlockedError('S2', false)
  const launch = await deployAndLaunchWslCerudend('Ubuntu', {
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: the mocked steps never use the holder or transport.
    holder: {} as WslDistroHolder,
    // oxlint-disable-next-line typescript/consistent-type-assertions -- SAFETY: as above.
    createTransport: () => ({}) as CerudendHostTransport,
    readRegistryId: async () => null,
    readIncumbent: async () => ({
      census: UNVERIFIABLE_CERUDEND_TERMINAL_CENSUS,
      readiness: null,
      recount: async () => UNVERIFIABLE_CERUDEND_TERMINAL_CENSUS,
      releaseAdmission: async () => {},
      launchBlocked: s2
    })
  })
  expect(launch).toMatchObject({ outcome: 'deferred', launchBlocked: s2 })
})
