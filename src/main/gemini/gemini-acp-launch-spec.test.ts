import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { acpModelListingForRelease } from '../acp/discovery/acp-model-discovery-policy'
import { agentMcpConfigLocations } from '../mcp-servers/agent-configs/agent-mcp-config-locations'
import { GEMINI_LAUNCH_SPEC } from './gemini-acp-launch-spec'
import { geminiConfigDir } from './gemini-config-dir'

describe('GEMINI_LAUNCH_SPEC', () => {
  const homePath = resolve('/tmp/gemini-home')
  const customHome = resolve('/tmp/gemini-custom-home')

  it('gates --list-models discovery at Gemini CLI 0.72.0', () => {
    expect(acpModelListingForRelease(GEMINI_LAUNCH_SPEC.modelDiscovery, '0.71.9')).toBeNull()
    expect(acpModelListingForRelease(GEMINI_LAUNCH_SPEC.modelDiscovery, null)).toBeNull()
    const listing = acpModelListingForRelease(GEMINI_LAUNCH_SPEC.modelDiscovery, '0.72.0')
    expect(listing?.kind).toBe('command')
    if (listing?.kind === 'command') {
      expect(listing.args).toEqual(['--list-models'])
      expect(listing.listingNamesConfiguredModel).toBe(false)
    }
  })

  it('configures permission modes and compaction', () => {
    expect(GEMINI_LAUNCH_SPEC.permissionModeConfig?.values).toEqual({
      ask: 'default',
      'accept-edits': 'auto_edit',
      'full-access': 'yolo'
    })
    expect(GEMINI_LAUNCH_SPEC.compaction).toBe(true)
  })

  it('honors GEMINI_CLI_HOME and ignores relative overrides for config and MCP paths', async () => {
    expect(geminiConfigDir({}, homePath)).toBe(join(homePath, '.gemini'))
    expect(geminiConfigDir({ GEMINI_CLI_HOME: 'relative/path' }, homePath)).toBe(
      join(homePath, '.gemini')
    )
    expect(geminiConfigDir({ GEMINI_CLI_HOME: customHome }, homePath)).toBe(
      join(customHome, '.gemini')
    )

    expect(
      GEMINI_LAUNCH_SPEC.modelConfigFiles?.({
        env: { GEMINI_CLI_HOME: customHome },
        homePath,
        directory: homePath
      })
    ).toEqual([join(customHome, '.gemini', 'settings.json'), join(customHome, '.gemini', '.env')])

    const locations = await agentMcpConfigLocations('gemini', {
      homeDir: homePath,
      env: { GEMINI_CLI_HOME: customHome },
      platform: process.platform
    })
    expect(locations).toEqual([
      {
        agent: 'gemini',
        path: join(customHome, '.gemini', 'settings.json'),
        format: 'json',
        scope: 'user'
      }
    ])
  })

  it('respects the explicit platform argument for tilde expansion, absoluteness, and joining', () => {
    expect(geminiConfigDir({ GEMINI_CLI_HOME: 'C:\\foo' }, 'C:\\Users\\alice', 'win32')).toBe(
      'C:\\foo\\.gemini'
    )
    expect(
      geminiConfigDir({ gemini_cli_home: '\\\\server\\share' }, 'C:\\Users\\alice', 'win32')
    ).toBe('\\\\server\\share\\.gemini')
    expect(geminiConfigDir({ GEMINI_CLI_HOME: 'C:/foo' }, 'C:\\Users\\alice', 'win32')).toBe(
      'C:\\foo\\.gemini'
    )
    expect(geminiConfigDir({ GEMINI_CLI_HOME: '~\\custom' }, 'C:\\Users\\alice', 'win32')).toBe(
      'C:\\Users\\alice\\custom\\.gemini'
    )
    expect(geminiConfigDir({ GEMINI_CLI_HOME: '~/custom' }, 'C:\\Users\\alice', 'win32')).toBe(
      'C:\\Users\\alice\\custom\\.gemini'
    )
    expect(geminiConfigDir({ GEMINI_CLI_HOME: 'C:\\foo' }, '/home/alice', 'linux')).toBe(
      '/home/alice/.gemini'
    )
    expect(geminiConfigDir({ GEMINI_CLI_HOME: '~' }, '', 'linux')).toBe('.gemini')
    expect(geminiConfigDir({ GEMINI_CLI_HOME: '~/custom' }, '', 'linux')).toBe('.gemini')
  })
})
