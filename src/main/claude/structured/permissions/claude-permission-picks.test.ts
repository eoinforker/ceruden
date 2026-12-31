import { describe, expect, it } from 'vitest'
import { claudeAlreadyInBuildPermissionMode } from './claude-permission-picks'

describe('claudeAlreadyInBuildPermissionMode', () => {
  it('returns true for a clean initial launch matching target or when recorded buildPermissionMode matches', () => {
    expect(
      claudeAlreadyInBuildPermissionMode(
        {
          appliedInputOptions: new Map(),
          launchIntent: { permissionMode: 'default' }
        },
        'default',
        false,
        false,
        false
      )
    ).toBe(true)

    expect(
      claudeAlreadyInBuildPermissionMode(
        {
          appliedInputOptions: new Map([
            ['interactionMode', 'default'],
            ['buildPermissionMode', 'acceptEdits']
          ]),
          launchIntent: { permissionMode: 'acceptEdits' },
          permissionPick: 2
        },
        'acceptEdits',
        false,
        false,
        false
      )
    ).toBe(true)
  })

  it('returns false when recorded buildPermissionMode disagrees with target even if launchIntent matches', () => {
    expect(
      claudeAlreadyInBuildPermissionMode(
        {
          appliedInputOptions: new Map([['buildPermissionMode', 'acceptEdits']]),
          launchIntent: { permissionMode: 'default' }
        },
        'default',
        false,
        false,
        false
      )
    ).toBe(false)
  })

  it('returns false when recorded buildPermissionMode was cleared after a prior turn or live pick', () => {
    expect(
      claudeAlreadyInBuildPermissionMode(
        {
          appliedInputOptions: new Map([['interactionMode', 'default']]),
          launchIntent: { permissionMode: 'default' }
        },
        'default',
        false,
        false,
        false
      )
    ).toBe(false)

    expect(
      claudeAlreadyInBuildPermissionMode(
        {
          appliedInputOptions: new Map(),
          launchIntent: { permissionMode: 'default' },
          permissionPick: 1
        },
        'default',
        false,
        false,
        false
      )
    ).toBe(false)

    expect(
      claudeAlreadyInBuildPermissionMode(
        {
          appliedInputOptions: new Map(),
          launchIntent: { permissionMode: 'default' },
          keptModeOwed: 'default'
        },
        'default',
        false,
        false,
        false
      )
    ).toBe(false)
  })

  it('returns false when firstRootInit opened in a different permission mode than target', () => {
    expect(
      claudeAlreadyInBuildPermissionMode(
        {
          appliedInputOptions: new Map(),
          launchIntent: { permissionMode: 'default' },
          firstRootInit: { permissionMode: 'acceptEdits' }
        },
        'default',
        false,
        false,
        false
      )
    ).toBe(false)
  })
})
