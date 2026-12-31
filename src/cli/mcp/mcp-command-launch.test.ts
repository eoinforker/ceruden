import { describe, expect, it } from 'vitest'
import { prepareMcpCommandLaunch } from './mcp-command-launch'

describe('prepareMcpCommandLaunch CERUDEN_USER_DATA_PATH boundary', () => {
  it('preserves CERUDEN_USER_DATA_PATH only for opted-in structured-session launches', () => {
    const server = { command: process.execPath, args: ['server.js'], env: {} }
    const sealedBase = {
      CERUDEN_STRUCTURED_SESSION: '1',
      CERUDEN_AGENT_SESSION_ID: 'chat-1',
      CERUDEN_USER_DATA_PATH: '/custom/ceruden-profile',
      ELECTRON_RUN_AS_NODE: '1',
      CERUDEN_MCP_STDIO_TARGET: '{"command":"node"}'
    }

    const bridged = prepareMcpCommandLaunch(server, process.cwd(), {
      platform: 'linux',
      baseEnv: sealedBase,
      preserveUserDataPath: true
    })
    expect(bridged.env.CERUDEN_USER_DATA_PATH).toBe('/custom/ceruden-profile')
    expect(bridged.env.CERUDEN_AGENT_SESSION_ID).toBe('chat-1')
    expect(bridged.env.ELECTRON_RUN_AS_NODE).toBeUndefined()
    expect(bridged.env.CERUDEN_MCP_STDIO_TARGET).toBeUndefined()

    // Default callers (ceru mcp connect / exec) and non-structured shells still strip it.
    expect(
      prepareMcpCommandLaunch(server, process.cwd(), { platform: 'linux', baseEnv: sealedBase }).env
        .CERUDEN_USER_DATA_PATH
    ).toBeUndefined()
    expect(
      prepareMcpCommandLaunch(server, process.cwd(), {
        platform: 'linux',
        baseEnv: {
          CERUDEN_USER_DATA_PATH: '/custom/ceruden-profile',
          CERUDEN_STRUCTURED_SESSION: ''
        },
        preserveUserDataPath: true
      }).env.CERUDEN_USER_DATA_PATH
    ).toBeUndefined()
  })

  it('matches structured marker and CERUDEN_USER_DATA_PATH case-insensitively on Windows', () => {
    const server = { command: 'C:\\node\\node.exe', args: ['server.js'], env: {} }
    const winBase = {
      ceruden_structured_session: '1',
      ceruden_user_data_path: 'C:\\Users\\alice\\AppData\\Roaming\\ceruden-dev',
      ceruden_mcp_stdio_target_0: 'chunk'
    }

    const kept = prepareMcpCommandLaunch(server, 'C:\\work', {
      platform: 'win32',
      baseEnv: winBase,
      preserveUserDataPath: true
    })
    expect(kept.env.ceruden_user_data_path).toBe('C:\\Users\\alice\\AppData\\Roaming\\ceruden-dev')
    expect(kept.env.ceruden_mcp_stdio_target_0).toBeUndefined()

    const overridden = prepareMcpCommandLaunch(
      { ...server, env: { CERUDEN_USER_DATA_PATH: 'C:\\explicit\\profile' } },
      'C:\\work',
      { platform: 'win32', baseEnv: winBase, preserveUserDataPath: true }
    )
    expect(overridden.env.CERUDEN_USER_DATA_PATH).toBe('C:\\explicit\\profile')
    expect(overridden.env.ceruden_user_data_path).toBeUndefined()
  })
})
