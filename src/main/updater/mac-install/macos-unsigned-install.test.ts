import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { UpdateStatus } from '../../../shared/updater/update-status-types'
import { UpdaterSetup } from '../lifecycle/updater-setup'

const { unsignedMac, recordUpdaterLifecycle } = vi.hoisted(() => ({
  unsignedMac: { value: true },
  recordUpdaterLifecycle: vi.fn()
}))

const jsUpdater = Object.assign(new EventEmitter(), {
  setFeedURL: vi.fn(),
  checkForUpdates: vi.fn(async (): Promise<unknown> => null),
  downloadUpdate: vi.fn(async (): Promise<unknown> => null),
  quitAndInstall: vi.fn()
})

vi.mock('electron', async () => {
  const { EventEmitter: Emitter } = await import('node:events')
  return {
    app: Object.assign(new Emitter(), { isPackaged: true, getVersion: () => '1.4.224' }),
    autoUpdater: new Emitter(),
    powerMonitor: new Emitter()
  }
})
vi.mock('../electron-updater-loader', () => ({ loadElectronAutoUpdater: () => jsUpdater }))
vi.mock('../macos-unsigned-install', () => ({
  UNSIGNED_MAC_INSTALL: true,
  isUnsignedMacInstall: () => unsignedMac.value
}))
vi.mock('../linux-package/linux-update-package-type', () => ({
  getLinuxPackageType: () => 'non-root',
  getLinuxRootPackageType: () => null,
  isExternallyManagedLinuxInstall: () => false
}))
vi.mock('../mac-install/macos-shipit-scheduling', () => ({ configureMacShipItScheduling: vi.fn() }))
vi.mock('../updater-lifecycle-diagnostics', () => ({ recordUpdaterLifecycle }))
vi.mock('../releases/updater-changelog', () => ({ fetchChangelog: vi.fn(async () => null) }))
vi.mock('../../runtime/bun-aot-runtime-lifecycle', () => ({
  prestageBunAotRuntimeForUpdate: vi.fn(async () => {})
}))

const NOW = Date.UTC(2026, 11, 29, 12, 0, 0)

class TestUnsignedMacUpdater extends UpdaterSetup {
  readonly statuses: UpdateStatus[] = []

  protected override sendStatus(status: UpdateStatus, options?: { force?: boolean }): void {
    this.statuses.push(status)
    super.sendStatus(status, options)
  }

  beginManualCheckForTest(): void {
    this.activeUpdateCheckAttemptId = 1
    this.activeUpdateCheckLaunchAttemptId = 1
    this.userInitiatedCheck = true
  }

  arrangeDownloadedForTest(version: string): void {
    this.currentStatus = { state: 'downloaded', version }
    this.availableVersion = version
  }
}

describe('unsigned macOS graceful update handling', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW })
    vi.spyOn(process, 'platform', 'get').mockReturnValue('darwin')
    unsignedMac.value = true
    recordUpdaterLifecycle.mockReset()
    jsUpdater.removeAllListeners()
    jsUpdater.downloadUpdate.mockClear()
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('publishes externallyManaged with a concrete releaseUrl and returns manual-download guidance on downloadUpdate()', async () => {
    const updater = new TestUnsignedMacUpdater()
    updater.setupAutoUpdater(null, { getLastUpdateCheckAt: () => NOW })

    expect(updater.getRemoteServerUpdateSupport()).toEqual({
      installMode: 'interactive',
      automatic: false,
      reason: 'manual-service-update-required'
    })

    updater.beginManualCheckForTest()
    jsUpdater.emit('checking-for-update')
    jsUpdater.emit('update-available', { version: '1.4.226' })
    await Promise.resolve()
    await Promise.resolve()
    await Promise.resolve()

    const offered = updater.statuses.find(
      (status): status is Extract<UpdateStatus, { state: 'available' }> =>
        status.state === 'available'
    )
    expect(offered).toMatchObject({
      state: 'available',
      version: '1.4.226',
      externallyManaged: true,
      releaseUrl: 'https://github.com/eoinforker/ceruden/releases/tag/v1.4.226'
    })

    updater.downloadUpdate()
    const errorStatus = updater.getUpdateStatus()
    expect(errorStatus).toMatchObject({
      state: 'error',
      version: '1.4.226',
      messageCode: 'macosUnsignedManualInstall',
      retryable: false
    })
    if (errorStatus.state === 'error') {
      expect(errorStatus.message).toContain(
        'https://github.com/eoinforker/ceruden/releases/tag/v1.4.226'
      )
    }
    expect(recordUpdaterLifecycle).toHaveBeenCalledWith('macos_unsigned_download_blocked', {
      version: '1.4.226'
    })
    expect(jsUpdater.downloadUpdate).not.toHaveBeenCalled()
  })

  it('reports unsupported-install readiness when unsigned macOS has a downloaded status', () => {
    const updater = new TestUnsignedMacUpdater()
    updater.arrangeDownloadedForTest('1.4.226')
    expect(updater.getInstallReadiness('1.4.226')).toEqual({
      ok: false,
      reason: 'unsupported-install'
    })
  })
})
