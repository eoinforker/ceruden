import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  collectLocalHandoffBundle,
  sanitizeJsonConfig,
  sanitizeTomlConfig
} from './cloud-computer-local-handoff'

const tempDirs: string[] = []

async function createTempHome(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'ceruden-handoff-test-'))
  tempDirs.push(dir)
  return dir
}

describe('cloud-computer-local-handoff security & BYO sync', () => {
  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!
      await rm(dir, { recursive: true, force: true })
    }
  })

  it('collects sanitized Claude, Codex, OpenCode configs and skills while scrubbing secrets and ignoring credential files', async () => {
    const home = await createTempHome()

    await mkdir(join(home, '.claude'), { recursive: true })
    await writeFile(join(home, '.claude', 'CLAUDE.md'), '# User Claude instructions\nUse pnpm.\n')
    await writeFile(
      join(home, '.claude', 'settings.json'),
      JSON.stringify({
        model: 'claude-sonnet-4-6',
        apiKey: 'sk-ant-supersecret123456',
        apiKeyHelper: '/usr/local/bin/get-key',
        authToken: 'ghp_1234567890abcdefghij',
        env: {
          ANTHROPIC_API_KEY: 'sk-ant-envsecret123456',
          CLAUDE_CODE_ENABLE_TELEMETRY: '0'
        },
        permissions: { defaultMode: 'acceptEdits' }
      })
    )

    await mkdir(join(home, '.codex'), { recursive: true })
    await writeFile(join(home, '.codex', 'AGENTS.md'), '# Codex rules\n')
    await writeFile(
      join(home, '.codex', 'config.toml'),
      [
        'model = "gpt-5.4"',
        'openai_api_key = "sk-proj-secretvalue123456"',
        '',
        '[auth]',
        'access_token = "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig123456"',
        '',
        '[mcp_servers.docs]',
        'command = "npx"',
        'args = ["-y", "docs-mcp"]',
        '',
        '[mcp_servers.docs.env]',
        'DOCS_API_TOKEN = "secret-token"',
        'NODE_ENV = "production"'
      ].join('\n')
    )

    await mkdir(join(home, '.config', 'opencode'), { recursive: true })
    await writeFile(
      join(home, '.config', 'opencode', 'opencode.json'),
      JSON.stringify({
        theme: 'dark',
        provider: {
          anthropic: {
            options: {
              apiKey: 'sk-ant-opencode123456789',
              baseURL: 'https://api.anthropic.com'
            }
          }
        }
      })
    )
    await writeFile(join(home, '.config', 'opencode', 'AGENTS.md'), '# OpenCode instructions\n')
    // Must NEVER be collected (not in allow-list).
    await writeFile(
      join(home, '.config', 'opencode', 'auth.json'),
      JSON.stringify({ token: 'never-upload-this' })
    )

    await mkdir(join(home, '.agents', 'skills', 'reviewer'), { recursive: true })
    await writeFile(
      join(home, '.agents', 'skills', 'reviewer', 'SKILL.md'),
      '# Reviewer Skill\nCheck security.\n'
    )

    const bundle = await collectLocalHandoffBundle(home)
    const byPath = new Map(
      bundle.map((file) => [file.remoteRelativePath, new TextDecoder().decode(file.bytes)])
    )

    expect(byPath.get('.claude/CLAUDE.md')).toContain('Use pnpm.')
    expect(byPath.get('.codex/AGENTS.md')).toBe('# Codex rules\n')
    expect(byPath.get('.config/opencode/AGENTS.md')).toBe('# OpenCode instructions\n')
    expect(byPath.get('.agents/skills/reviewer/SKILL.md')).toContain('Reviewer Skill')
    expect(byPath.has('.config/opencode/auth.json')).toBe(false)

    const claudeSettings = JSON.parse(byPath.get('.claude/settings.json')!)
    expect(claudeSettings).toEqual({
      model: 'claude-sonnet-4-6',
      env: { CLAUDE_CODE_ENABLE_TELEMETRY: '0' },
      permissions: { defaultMode: 'acceptEdits' }
    })

    const codexToml = byPath.get('.codex/config.toml')!
    expect(codexToml).toContain('model = "gpt-5.4"')
    expect(codexToml).toContain('[mcp_servers.docs]')
    expect(codexToml).toContain('NODE_ENV = "production"')
    expect(codexToml).not.toContain('openai_api_key')
    expect(codexToml).not.toContain('sk-proj-secretvalue')
    expect(codexToml).not.toContain('[auth]')
    expect(codexToml).not.toContain('DOCS_API_TOKEN')

    const opencodeJson = JSON.parse(byPath.get('.config/opencode/opencode.json')!)
    expect(opencodeJson).toEqual({
      theme: 'dark',
      provider: {
        anthropic: {
          options: {
            baseURL: 'https://api.anthropic.com'
          }
        }
      }
    })
  })

  it('drops empty configs once all secret fields are scrubbed', () => {
    expect(sanitizeJsonConfig(JSON.stringify({ apiKey: 'sk-ant-1234567890123456' }))).toBeNull()
    expect(sanitizeTomlConfig('[auth]\ntoken = "ghp_1234567890abcdef1234"\n')).toBeNull()
  })
})
