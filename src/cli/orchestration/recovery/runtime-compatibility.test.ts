import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  resolveCompatibilityCliCommand,
  resolvePackagedWindowsCompatibilityCommand,
  withInvokedCliCommandInNextStep
} from './runtime-compatibility'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('resolvePackagedWindowsCompatibilityCommand', () => {
  it('accepts the packaged launcher path a shared tool process publishes', () => {
    vi.stubEnv('CERUDEN_WINDOWS_PACKAGED_CLI_LAUNCHER', '1')
    vi.stubEnv(
      'CERUDEN_CLI_COMMAND',
      'C:\\Users\\alice\\AppData\\Local\\Programs\\ceruden\\resources\\bin\\ceruden.exe'
    )
    expect(resolvePackagedWindowsCompatibilityCommand()).toBe('ceru')
  })

  it('accepts a POSIX ceruden-ide path', () => {
    vi.stubEnv('CERUDEN_WINDOWS_PACKAGED_CLI_LAUNCHER', '1')
    vi.stubEnv('CERUDEN_CLI_COMMAND', '/opt/ceruden-ceruden/ceruden-ide')
    expect(resolvePackagedWindowsCompatibilityCommand()).toBe('ceruden-ide')
  })

  it('accepts mixed-case Windows executable basenames', () => {
    vi.stubEnv('CERUDEN_WINDOWS_PACKAGED_CLI_LAUNCHER', '1')
    vi.stubEnv('CERUDEN_CLI_COMMAND', 'C:\\Program Files\\Ceruden\\resources\\bin\\Ceruden.exe')
    expect(resolvePackagedWindowsCompatibilityCommand()).toBe('ceru')
  })

  it('still refuses anything that is not the Ceruden launcher', () => {
    vi.stubEnv('CERUDEN_WINDOWS_PACKAGED_CLI_LAUNCHER', '1')
    vi.stubEnv('CERUDEN_CLI_COMMAND', 'C:\\Tools\\ceruden-dev.exe')
    expect(() => resolvePackagedWindowsCompatibilityCommand()).toThrow(
      'did not provide a valid resume command'
    )
  })
})

describe('resolveCompatibilityCliCommand', () => {
  it('names a dev launcher path as ceruden-dev', () => {
    vi.stubEnv('CERUDEN_CLI_COMMAND', '/home/alice/ceruden/out/ceruden-dev')
    expect(resolveCompatibilityCliCommand()).toBe('ceruden-dev')
  })
})

describe('withInvokedCliCommandInNextStep', () => {
  it.runIf(process.platform === 'linux')(
    'rewrites executable commands without corrupting quoted selectors',
    () => {
      vi.stubEnv('CERUDEN_CLI_COMMAND', 'ceruden-ide')
      expect(
        withInvokedCliCommandInNextStep(
          "Run `ceru computer get-app-state --app <app> --json --environment 'ceru dev'` to see what the app shows now."
        )
      ).toBe(
        "Run `ceruden-ide computer get-app-state --app <app> --json --environment 'ceru dev'` to see what the app shows now."
      )
      expect(
        withInvokedCliCommandInNextStep(
          "Run `ceru computer get-app-state --app <app> --json --environment 'run ceru dev'` to see what the app shows now."
        )
      ).toBe(
        "Run `ceruden-ide computer get-app-state --app <app> --json --environment 'run ceru dev'` to see what the app shows now."
      )
      expect(
        withInvokedCliCommandInNextStep(
          "ceru status --environment 'it'\\''$ ceruden `ceru dev`' --json"
        )
      ).toBe("ceruden-ide status --environment 'it'\\''$ ceruden `ceru dev`' --json")
      expect(
        withInvokedCliCommandInNextStep(
          "Do not re-run 'ceru open' to recover, or check 'ceru status --json'."
        )
      ).toBe("Do not re-run 'ceruden-ide open' to recover, or check 'ceruden-ide status --json'.")
      expect(
        withInvokedCliCommandInNextStep('Element "a`b" not found. Run `ceruden snapshot`.')
      ).toBe('Element "a`b" not found. Run `ceruden-ide snapshot`.')
    }
  )
})
