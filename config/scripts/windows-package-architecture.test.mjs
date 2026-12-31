import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { parseDn } = require('builder-util-runtime')
const {
  applyWindowsInstallerArchiveFilter,
  getWindowsInstallerArtifactName,
  getWindowsUpdateChannelPublishOptions
} = require('../windows-package-architecture.cjs')

function loadBuilderConfigWithEnv(overrides) {
  const configPath = require.resolve('../electron-builder.config.cjs')
  const saved = new Map()
  for (const key of [
    'CERUDEN_WIN_HOURLY',
    'CERUDEN_WIN_ADHOC',
    'CERUDEN_HOURLY_BUILD_VERSION',
    'CERUDEN_ADHOC_BUILD_VERSION',
    'CERUDEN_WINDOWS_ARM64_BUILD'
  ]) {
    saved.set(key, process.env[key])
    delete process.env[key]
  }
  for (const [key, value] of Object.entries(overrides)) {
    process.env[key] = value
  }
  delete require.cache[configPath]
  try {
    return require(configPath)
  } finally {
    delete require.cache[configPath]
    for (const [key, value] of saved.entries()) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  }
}

describe('Windows package architecture', () => {
  it('gives native ARM64 installers a distinct name', () => {
    expect(getWindowsInstallerArtifactName({ CERUDEN_WINDOWS_ARM64_BUILD: '1' })).toBe(
      'ceruden-windows-setup-arm64.${ext}'
    )
    expect(getWindowsInstallerArtifactName({})).toBe('ceruden-windows-setup.${ext}')
  })

  it('publishes native ARM64 installers on their own update channel', () => {
    expect(getWindowsUpdateChannelPublishOptions({ CERUDEN_WINDOWS_ARM64_BUILD: '1' })).toEqual({
      channel: 'latest-arm64'
    })
    expect(getWindowsUpdateChannelPublishOptions({})).toEqual({})
  })

  it('keeps arm64 binaries decodable by the NSIS installer extractor on x64 and arm64 builds', () => {
    const arm64Env = { CERUDEN_WINDOWS_ARM64_BUILD: '1' }
    applyWindowsInstallerArchiveFilter(arm64Env)
    expect(arm64Env.ELECTRON_BUILDER_7Z_FILTER).toBe('BCJ2')

    const x64Env = {}
    applyWindowsInstallerArchiveFilter(x64Env)
    expect(x64Env.ELECTRON_BUILDER_7Z_FILTER).toBe('BCJ2')

    const customEnv = { ELECTRON_BUILDER_7Z_FILTER: 'BCJ' }
    applyWindowsInstallerArchiveFilter(customEnv)
    expect(customEnv.ELECTRON_BUILDER_7Z_FILTER).toBe('BCJ')
  })

  it('trusts only our own publisherName for release builds and omits it on unsigned dev channels', () => {
    const releaseConfig = loadBuilderConfigWithEnv({})
    expect(releaseConfig.win.signtoolOptions.publisherName).toEqual(['Ceruden'])
    expect(releaseConfig.win.verifyUpdateCodeSignature).toBeUndefined()

    // electron-updater compares only the CN when the name is not a full DN.
    const subject = parseDn('CN=Ceruden, O=Ceruden, L=San Francisco, S=California, C=US')
    const publishers = releaseConfig.win.signtoolOptions.publisherName
    expect(publishers.every((name) => parseDn(name).size === 0)).toBe(true)
    expect(publishers.includes(subject.get('CN'))).toBe(true)

    for (const devEnv of [
      { CERUDEN_WIN_HOURLY: '1', CERUDEN_HOURLY_BUILD_VERSION: '1.4.306-hourly.202612110100' },
      { CERUDEN_WIN_ADHOC: '1', CERUDEN_ADHOC_BUILD_VERSION: '1.4.306-adhoc.20261211010000' }
    ]) {
      const devConfig = loadBuilderConfigWithEnv(devEnv)
      expect(devConfig.win.signtoolOptions.publisherName).toBeUndefined()
      expect(devConfig.win.verifyUpdateCodeSignature).toBe(false)
    }
  })
})
