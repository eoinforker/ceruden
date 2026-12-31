import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  hasCustomCodexHomeOverride,
  hasCustomCodexHomeOverrideForLaunch
} from './codex-real-home-path'

const originalCodexHome = process.env.CODEX_HOME
const originalCerudenCodexHome = process.env.CERUDEN_CODEX_HOME

afterEach(() => {
  if (originalCodexHome === undefined) {
    delete process.env.CODEX_HOME
  } else {
    process.env.CODEX_HOME = originalCodexHome
  }
  if (originalCerudenCodexHome === undefined) {
    delete process.env.CERUDEN_CODEX_HOME
  } else {
    process.env.CERUDEN_CODEX_HOME = originalCerudenCodexHome
  }
})

describe('Codex custom home override Windows env case sensitivity', () => {
  const customHome = join(tmpdir(), 'ceruden-custom-codex-home')

  it('reads CODEX_HOME and CERUDEN_CODEX_HOME case-insensitively on win32', () => {
    expect(hasCustomCodexHomeOverride({ codex_home: customHome }, 'win32')).toBe(true)
    expect(
      hasCustomCodexHomeOverride(
        { codex_home: customHome, ceruden_codex_home: customHome },
        'win32'
      )
    ).toBe(false)
    expect(hasCustomCodexHomeOverride({ codex_home: customHome }, 'linux')).toBe(false)
    expect(
      hasCustomCodexHomeOverride(
        { CODEX_HOME: customHome, ceruden_codex_home: customHome, CERUDEN_CODEX_HOME: undefined },
        'win32'
      )
    ).toBe(true)
  })

  it('reads case-varied launch env overrides and explicit clears on win32', () => {
    delete process.env.CODEX_HOME
    delete process.env.CERUDEN_CODEX_HOME
    expect(
      hasCustomCodexHomeOverrideForLaunch(
        { codex_home: customHome, USERPROFILE: undefined },
        'win32'
      )
    ).toBe(true)
    expect(
      hasCustomCodexHomeOverrideForLaunch({ codex_home: customHome, HOME: undefined }, 'linux')
    ).toBe(false)

    process.env.CODEX_HOME = customHome
    expect(
      hasCustomCodexHomeOverrideForLaunch(
        { codex_home: undefined, USERPROFILE: undefined },
        'win32'
      )
    ).toBe(false)
  })
})
