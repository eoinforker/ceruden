import { homedir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import {
  configureDisabledChromiumFeatures,
  enableMainProcessGpuFeatures,
  patchPackagedProcessPath
} from './configure-process'

const switches = new Map<string, string>()

vi.mock('electron', () => ({
  app: {
    isPackaged: true,
    disableHardwareAcceleration: vi.fn(),
    commandLine: {
      hasSwitch: (name: string) => switches.has(name),
      getSwitchValue: (name: string) => switches.get(name) ?? '',
      appendSwitch: (name: string, value = '') => {
        switches.set(name, value)
      }
    }
  }
}))

const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform')
const originalPath = process.env.PATH
const originalPathCapital = process.env.Path
const originalArgv = [...process.argv]

afterEach(() => {
  switches.clear()
  process.argv = [...originalArgv]
  if (originalPlatform) {
    Object.defineProperty(process, 'platform', originalPlatform)
  }
  process.env.PATH = originalPath
  if (originalPathCapital === undefined) {
    delete process.env.Path
  } else {
    process.env.Path = originalPathCapital
  }
})

it('prepends Windows shims and appends npm, pnpm, and Yarn bins behind the inherited PATH', () => {
  const home = homedir()
  const system = 'C:\\Windows\\System32'
  Object.defineProperty(process, 'platform', { configurable: true, value: 'win32' })
  delete process.env.Path
  process.env.PATH = system

  patchPackagedProcessPath()

  const segments = (process.env.PATH ?? '').split(';')
  for (const shim of [join(home, '.volta', 'bin'), join(home, '.local', 'bin')]) {
    expect(segments.indexOf(shim)).toBeGreaterThan(-1)
    expect(segments.indexOf(shim)).toBeLessThan(segments.indexOf(system))
  }
  for (const fallback of [
    join(home, 'AppData', 'Roaming', 'npm'),
    join(home, 'AppData', 'Local', 'pnpm'),
    join(home, 'AppData', 'Local', 'Yarn', 'bin')
  ]) {
    expect(segments.indexOf(fallback)).toBeGreaterThan(segments.indexOf(system))
  }
})

it('disables SpareRendererForSitePerProcess and skips EarlyEstablishGpuChannel behind the fast window', () => {
  Object.defineProperty(process, 'platform', { configurable: true, value: 'darwin' })
  process.argv = ['electron', '.', '--serve', '--behind-fast-window']

  configureDisabledChromiumFeatures()
  enableMainProcessGpuFeatures()

  expect(switches.get('disable-features')).toContain('SpareRendererForSitePerProcess')
  expect(switches.get('enable-features') ?? '').not.toContain('EarlyEstablishGpuChannel')
})
