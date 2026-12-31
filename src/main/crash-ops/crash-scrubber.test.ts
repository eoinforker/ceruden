import { describe, expect, it } from 'vitest'
import { buildCrashEnvelope } from './crash-envelope'
import { scrubCrashEnvelope, scrubCrashText, scrubStackFrames } from './crash-scrubber'

const CANARY_ENV: NodeJS.ProcessEnv = {
  OPENAI_API_KEY: 'sk-proj-canarySecretOpenAiKey9876543210',
  GITHUB_TOKEN: 'ghp_CanaryGitHubTokenValue1234567890',
  CUSTOM_AUTH_SECRET: 'ultra_secret_custom_env_value_42',
  SAFE_MODE: 'production'
}

describe('crash-scrubber', () => {
  it('redacts home dirs, usernames, repo paths, tokens, API keys, Bearer headers, and prompts', () => {
    const raw = [
      'Crash for alice at /Users/alice/work/ceruden/secret-client/app.ts',
      'win path C:\\Users\\alice\\Documents\\private-repo\\index.ts',
      'linux path /home/alice/dev/secret-proj/main.ts',
      'tilde ~/private-notes/todo.md',
      'anthropic=sk-ant-api03-secretvalue1234567890',
      'ghp_abcdef1234567890abcdef123456',
      'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.signature123',
      'envSecret=ultra_secret_custom_env_value_42',
      'prompt="Write a private contract for Alice Corp"'
    ].join(' | ')

    const scrubbed = scrubCrashText(raw, {
      homeDir: '/Users/alice',
      username: 'alice',
      repoPaths: ['/Users/alice/work/ceruden/secret-client'],
      env: CANARY_ENV,
      maxLength: 2_000
    })

    for (const forbidden of [
      'alice',
      'secret-client',
      'private-repo',
      'secret-proj',
      'private-notes',
      'sk-ant-api03',
      'ghp_abcdef',
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
      'ultra_secret_custom_env_value_42',
      'Alice Corp',
      'private contract'
    ]) {
      expect(scrubbed).not.toContain(forbidden)
    }
    expect(scrubbed).toContain('[redacted-secret]')
    expect(scrubbed).toContain('[redacted-prompt]')
  })

  it('normalizes app-relative stack frames idempotently without leaking local user paths', () => {
    const stack = [
      'TypeError: Failed for /Users/alice/secret-repo with sk-proj-canarySecretOpenAiKey9876543210',
      '    at startEngine (/Users/alice/code/ceruden/out/main/fast-window-engine.js:42:11)',
      '    at Socket.emit (/Users/alice/code/ceruden/node_modules/ws/lib/websocket.js:18:5)',
      '    at customHandler (/Users/alice/private-plugin/secret.js:9:3)'
    ].join('\n')

    const frames = scrubStackFrames(stack, {
      homeDir: '/Users/alice',
      username: 'alice',
      env: CANARY_ENV
    })

    expect(frames).toHaveLength(3)
    expect(frames[0]).toContain('<app>/out/main/fast-window-engine.js:42:11')
    expect(frames[1]).toContain('<node_modules>/ws/lib/websocket.js:18:5')
    expect(frames[2]).not.toContain('alice')
    expect(frames[2]).not.toContain('private-plugin')

    const envelope = buildCrashEnvelope({
      role: 'fast-window-engine',
      kind: 'uncaughtException',
      error: Object.assign(new TypeError('boom'), { stack }),
      appVersion: '1.4.225',
      timestampMs: 1_735_520_000_000,
      uptimeSec: 17,
      id: 'env-test-1',
      scrubOptions: { homeDir: '/Users/alice', username: 'alice', env: CANARY_ENV }
    })

    const rescrubbed = scrubCrashEnvelope(envelope, {
      homeDir: '/Users/alice',
      username: 'alice',
      env: CANARY_ENV
    })
    expect(rescrubbed.stackFrames).toEqual(envelope.stackFrames)
  })

  it('leaks zero secrets or non-allowlisted fields in serialized crash envelopes', () => {
    const error = Object.assign(
      new Error(
        'Request failed: Bearer superSecretBearerToken999999 sk-proj-canarySecretOpenAiKey9876543210 ghp_CanaryGitHubTokenValue1234567890 userPrompt="secret user prompt" /Users/alice/my-repo'
      ),
      {
        code: 'ECONNRESET',
        prompt: 'top secret prompt body',
        authorization: 'Bearer anotherSecretToken1234567890',
        stack:
          'Error: leak\n    at send (/Users/alice/my-repo/src/main/crash-ops/crash-uploader.ts:12:4)'
      }
    )

    const envelope = buildCrashEnvelope({
      role: 'electron-main',
      kind: 'unhandledRejection',
      error,
      appVersion: '1.4.225',
      timestampMs: 1_735_520_001_000,
      uptimeSec: 42,
      id: 'env-test-2',
      scrubOptions: {
        homeDir: '/Users/alice',
        username: 'alice',
        repoPaths: ['/Users/alice/my-repo'],
        env: CANARY_ENV
      }
    })

    const serialized = JSON.stringify(envelope)
    expect(Object.keys(envelope).sort()).toEqual([
      'appVersion',
      'arch',
      'errorCode',
      'errorMessage',
      'errorName',
      'id',
      'kind',
      'os',
      'osRelease',
      'role',
      'schemaVersion',
      'stackFrames',
      'timestamp',
      'uptimeSec'
    ])
    expect(envelope.errorCode).toBe('ECONNRESET')
    expect(envelope.uptimeSec).toBe(42)
    for (const secret of [
      'superSecretBearerToken999999',
      'sk-proj-canarySecretOpenAiKey9876543210',
      'ghp_CanaryGitHubTokenValue1234567890',
      'secret user prompt',
      'top secret prompt body',
      'anotherSecretToken1234567890',
      'alice',
      'my-repo'
    ]) {
      expect(serialized).not.toContain(secret)
    }
  })
})
