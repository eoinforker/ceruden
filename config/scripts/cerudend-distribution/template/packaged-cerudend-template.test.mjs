import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { cerudendTemplateMacEntitlements } = require('./packaged-cerudend-template.cjs')

const ENTITLEMENTS = '/repo/resources/build/entitlements.mac.plist'
const TEMPLATE_DIR = join('/app/Contents/Resources', 'cerudend-template')

describe('cerudendTemplateMacEntitlements', () => {
  it('gives the cerudend server binary the app entitlements', () => {
    const cerudend = join(TEMPLATE_DIR, 'targets', 'darwin-arm64', 'cerudend')
    expect(cerudendTemplateMacEntitlements(cerudend, ENTITLEMENTS)).toBe(ENTITLEMENTS)
  })

  it('signs other template binaries with default entitlements', () => {
    for (const path of [
      join('/app/Contents/Resources', 'ripgrep', 'darwin-arm64', 'rg'),
      join(TEMPLATE_DIR, 'targets', 'darwin-x64', 'cerudend-browser'),
      join(TEMPLATE_DIR, 'targets', 'darwin-x64', 'cerudend.node'),
      join(TEMPLATE_DIR, 'cerudend', 'addon.node')
    ]) {
      expect(cerudendTemplateMacEntitlements(path, ENTITLEMENTS)).toBeUndefined()
    }
  })
})
