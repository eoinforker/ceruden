import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { parse as parseYaml } from 'yaml'

const require = createRequire(import.meta.url)
const REPO_ROOT = resolve(import.meta.dirname, '../..')
const BUILDER_CONFIG_PATH = require.resolve('../electron-builder.config.cjs')
const CASK_PATH = resolve(REPO_ROOT, 'Casks/ceruden.rb')
const WORKFLOW_PATH = resolve(REPO_ROOT, '.github/workflows/perient-release.yml')

const MANAGED_ENV_KEYS = [
  'CERUDEN_MAC_RELEASE',
  'PERIENT_MAC_RELEASE',
  'CERUDEN_MAC_HOURLY',
  'CERUDEN_MAC_ADHOC',
  'CERUDEN_WIN_HOURLY',
  'CERUDEN_WIN_ADHOC',
  'CERUDEN_LINUX_HOURLY',
  'CERUDEN_LINUX_ADHOC',
  'CERUDEN_LINUX_ARM64_RELEASE',
  'CERUDEN_WINDOWS_ARM64_BUILD',
  'CERUDEN_HOURLY_BUILD_VERSION',
  'CERUDEN_ADHOC_BUILD_VERSION',
  'CERUDEN_MAC_TEAM_ID',
  'PERIENT_MAC_TEAM_ID',
  'CERUDEN_ALLOW_UNSIGNED',
  'PERIENT_ALLOW_UNSIGNED',
  'CERUDEN_DEV_RELEASE_REPO',
  'PERIENT_DEV_RELEASE_REPO',
  'CERUDEN_WIN_PUBLISHER_NAME',
  'PERIENT_WIN_PUBLISHER_NAME',
  'WIN_CSC_LINK',
  'CSC_LINK'
]

function loadBuilderConfig(overrides = {}) {
  const saved = new Map()
  for (const key of MANAGED_ENV_KEYS) {
    saved.set(key, process.env[key])
    delete process.env[key]
  }
  for (const [key, value] of Object.entries(overrides)) {
    if (value !== undefined) {
      process.env[key] = value
    }
  }
  delete require.cache[BUILDER_CONFIG_PATH]
  try {
    return require(BUILDER_CONFIG_PATH)
  } finally {
    delete require.cache[BUILDER_CONFIG_PATH]
    for (const [key, value] of saved.entries()) {
      if (value === undefined) {
        delete process.env[key]
      } else {
        process.env[key] = value
      }
    }
  }
}

describe('Ceruden desktop packaging & release hardening', () => {
  it('removes hardcoded Ceruden/Ceruden team ID and dev repos from electron-builder config source', () => {
    const source = readFileSync(BUILDER_CONFIG_PATH, 'utf8')
    expect(source).not.toContain('6CX3WHS9HZ')
    expect(source).not.toContain("'ceruden-hourly'")
    expect(source).not.toContain("'ceruden-adhoc'")
  })

  it('emits consistent ceruden-* artifact names across macOS, Windows, and Linux', () => {
    const defaultConfig = loadBuilderConfig()
    expect(defaultConfig.appId).toBe('com.ceruden.app')
    expect(defaultConfig.productName).toBe('Ceruden')
    expect(defaultConfig.mac.artifactName).toBe('ceruden-macos-${arch}.${ext}')
    expect(defaultConfig.dmg.artifactName).toBe('ceruden-macos-${arch}.${ext}')
    expect(defaultConfig.nsis.artifactName).toBe('ceruden-windows-setup.${ext}')
    expect(defaultConfig.appImage.artifactName).toBe('ceruden-linux.${ext}')
    expect(defaultConfig.deb.packageName).toBe('ceruden')
    expect(defaultConfig.deb.artifactName).toBe('ceruden_${version}_${arch}.${ext}')
    expect(defaultConfig.rpm.packageName).toBe('ceruden')
    expect(defaultConfig.rpm.artifactName).toBe('ceruden-${version}.${arch}.${ext}')
    expect(defaultConfig.mac.extraResources).toContainEqual({
      from: 'resources/darwin/bin/ceruden',
      to: 'bin/ceruden'
    })

    const arm64Config = loadBuilderConfig({
      CERUDEN_WINDOWS_ARM64_BUILD: '1',
      CERUDEN_LINUX_ARM64_RELEASE: '1'
    })
    expect(arm64Config.nsis.artifactName).toBe('ceruden-windows-setup-arm64.${ext}')
    expect(arm64Config.appImage.artifactName).toBe('ceruden-linux-arm64.${ext}')
  })

  it('fails closed on macOS release builds when CERUDEN_MAC_TEAM_ID is unset', () => {
    expect(() => loadBuilderConfig({ CERUDEN_MAC_RELEASE: '1' })).toThrow(/CERUDEN_MAC_TEAM_ID/)
    expect(() =>
      loadBuilderConfig({ PERIENT_MAC_RELEASE: '1', PERIENT_MAC_TEAM_ID: '   ' })
    ).toThrow(/CERUDEN_MAC_TEAM_ID/)
  })

  it('still honours the release variable names the workflow sets', () => {
    const signed = loadBuilderConfig({
      PERIENT_MAC_RELEASE: '1',
      PERIENT_MAC_TEAM_ID: 'TESTTEAM99'
    })
    expect(signed.mac.notarize).toBe(true)
    const unsigned = loadBuilderConfig({ CERUDEN_MAC_RELEASE: '1', PERIENT_ALLOW_UNSIGNED: '1' })
    expect(unsigned.mac.notarize).toBe(false)
    const windows = loadBuilderConfig({
      WIN_CSC_LINK: 'base64-cert-placeholder',
      PERIENT_WIN_PUBLISHER_NAME: 'Ceruden OSS'
    })
    expect(windows.win.signtoolOptions.publisherName).toEqual(['Ceruden OSS'])
  })

  it('enables signing/notarization when CERUDEN_MAC_TEAM_ID is set and allows explicit unsigned builds', () => {
    const signedConfig = loadBuilderConfig({
      CERUDEN_MAC_RELEASE: '1',
      CERUDEN_MAC_TEAM_ID: 'TESTTEAM99'
    })
    expect(signedConfig.forceCodeSigning).toBe(true)
    expect(signedConfig.mac.hardenedRuntime).toBe(true)
    expect(signedConfig.mac.notarize).toBe(true)
    expect(typeof signedConfig.mac.sign).toBe('string')

    const unsignedConfig = loadBuilderConfig({
      CERUDEN_MAC_RELEASE: '1',
      CERUDEN_ALLOW_UNSIGNED: '1'
    })
    expect(unsignedConfig.forceCodeSigning).toBe(false)
    expect(unsignedConfig.mac.hardenedRuntime).toBe(false)
    expect(unsignedConfig.mac.notarize).toBe(false)
    expect(unsignedConfig.mac.identity).toBe('-')
    expect(unsignedConfig.mac.sign).toBeUndefined()
    expect(unsignedConfig.win.verifyUpdateCodeSignature).toBe(false)
    expect(unsignedConfig.win.signtoolOptions.publisherName).toBeUndefined()
  })

  it('uses native Windows signtool when WIN_CSC_LINK is configured', () => {
    const cscConfig = loadBuilderConfig({
      WIN_CSC_LINK: 'base64-cert-placeholder'
    })
    expect(cscConfig.win.signtoolOptions.sign).toBeUndefined()
    expect(cscConfig.win.signtoolOptions.publisherName).toBeUndefined()

    const cscWithPublisher = loadBuilderConfig({
      WIN_CSC_LINK: 'base64-cert-placeholder',
      CERUDEN_WIN_PUBLISHER_NAME: 'Ceruden OSS'
    })
    expect(cscWithPublisher.win.signtoolOptions.sign).toBeUndefined()
    expect(cscWithPublisher.win.signtoolOptions.publisherName).toEqual(['Ceruden OSS'])
  })

  it('never targets upstream ceruden-hourly/ceruden-adhoc for dev channels and keeps releases draft by default', () => {
    const releaseConfig = loadBuilderConfig()
    expect(releaseConfig.publish).toMatchObject({
      provider: 'github',
      owner: 'eoinforker',
      repo: 'ceruden',
      releaseType: 'draft'
    })

    const hourlyConfig = loadBuilderConfig({
      CERUDEN_LINUX_HOURLY: '1',
      CERUDEN_HOURLY_BUILD_VERSION: '0.1.0-hourly.202612190100'
    })
    expect(hourlyConfig.publish).toMatchObject({
      owner: 'eoinforker',
      repo: 'ceruden',
      releaseType: 'prerelease'
    })

    const customDevRepoConfig = loadBuilderConfig({
      CERUDEN_WIN_ADHOC: '1',
      CERUDEN_ADHOC_BUILD_VERSION: '0.1.0-adhoc.20261219010000',
      CERUDEN_DEV_RELEASE_REPO: 'ceruden-nightly'
    })
    expect(customDevRepoConfig.publish).toMatchObject({
      owner: 'eoinforker',
      repo: 'ceruden-nightly',
      releaseType: 'prerelease'
    })
  })

  it('ships a clean Homebrew cask pointing at eoinforker/ceruden and com.ceruden.app', () => {
    const cask = readFileSync(CASK_PATH, 'utf8')
    expect(cask).toContain('cask "ceruden" do')
    expect(cask).toContain(
      'url "https://github.com/eoinforker/ceruden/releases/download/v#{version}/ceruden-macos-#{arch}.dmg"'
    )
    expect(cask).toContain('name "Ceruden"')
    expect(cask).toContain('app "Ceruden.app"')
    expect(cask).toContain('binary "#{appdir}/Ceruden.app/Contents/Resources/bin/ceruden"')
    expect(cask).toContain('~/Library/Preferences/com.ceruden.app.plist')
    expect(cask).not.toContain('6CX3WHS9HZ')
  })

  it('ships a valid, fail-closed GitHub Actions release workflow publishing draft releases', () => {
    const workflowText = readFileSync(WORKFLOW_PATH, 'utf8')
    const workflow = parseYaml(workflowText)
    expect(workflow.on.push.tags).toEqual(['v*'])
    expect(workflow.on.workflow_dispatch.inputs).toHaveProperty('release_tag')
    expect(workflow.on.workflow_dispatch.inputs).toHaveProperty('allow_unsigned')
    expect(workflow.jobs).toHaveProperty('preflight')
    expect(workflow.jobs).toHaveProperty('build-macos')
    expect(workflow.jobs).toHaveProperty('build-windows')
    expect(workflow.jobs).toHaveProperty('build-linux')
    expect(workflow.jobs).toHaveProperty('publish-draft-release')
    expect(workflow.jobs['build-macos'].strategy.matrix.include).toEqual([
      { arch: 'arm64', runner: 'macos-15' },
      { arch: 'x64', runner: 'macos-15-intel' }
    ])
    expect(workflow.jobs['build-windows']['runs-on']).toBe('windows-latest')
    expect(workflow.jobs['build-linux']['runs-on']).toBe('ubuntu-latest')
    expect(workflowText).toContain('PERIENT_MAC_TEAM_ID')
    expect(workflowText).toContain('APPLE_API_KEY')
    expect(workflowText).toContain('APPLE_API_KEY_ID')
    expect(workflowText).toContain('APPLE_API_ISSUER')
    expect(workflowText).toContain('WIN_CSC_LINK')
    expect(workflowText).toContain('WIN_CSC_KEY_PASSWORD')
    expect(workflowText).toContain('SHA256SUMS.txt')
    expect(workflowText).toContain('latest-mac.yml')
    expect(workflowText).toContain('latest.yml')
    expect(workflowText).toContain('latest-linux.yml')
    expect(workflowText).toContain('--draft')
    expect(workflowText).not.toContain('6CX3WHS9HZ')
  })
})
