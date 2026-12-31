import { describe, expect, it } from 'vitest'
import {
  detectPastedSecrets,
  redactPastedSecrets,
  secretPlaceholder,
  type PastedSecretKind
} from './pasted-secret-guard'

// Synthesize test-only placeholder tokens dynamically so no static credential string exists in source.
const TOKENS: Record<Exclude<PastedSecretKind, 'PRIVATE_KEY' | 'ENV_SECRET'>, string> = {
  ANTHROPIC_API_KEY: ['sk', 'ant', 'api03', 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4'].join('-'),
  OPENAI_PROJECT_KEY: ['sk', 'proj', 'AbCdEfGhIjKlMnOpQrStUvWxYz0123'].join('-'),
  OPENAI_API_KEY: ['sk', 'AbCdEfGhIjKlMnOpQrStUvWx1234'].join('-'),
  GOOGLE_API_KEY: `AIza${'SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q'}`,
  GITHUB_TOKEN: `ghp_${'a1B2c3D4e5F6g7H8i9J0k1L2m3N4o5P6q7R8'}`,
  GITHUB_PAT: `github_pat_${'11ABCDEFG0123456789_abcdefghijklmnopqrstuv'}`,
  SLACK_TOKEN: ['xoxb', '123456789012', '123456789012', 'AbCdEfGhIjKlMnOp'].join('-'),
  HNK_TOKEN: `hnk_${'0123456789abcdef0123456789abcdef'}`
}

const PEM_KEY = [
  '-----BEGIN RSA PRIVATE KEY-----',
  'MIIEowIBAAKCAQEAnFakeTestPayloadNotARealKey0123456789',
  '-----END RSA PRIVATE KEY-----'
].join('\n')

describe('pasted-secret-guard', () => {
  it.each(
    Object.entries(TOKENS) as [Exclude<PastedSecretKind, 'PRIVATE_KEY' | 'ENV_SECRET'>, string][]
  )('detects and round-trip redacts %s', (kind, token) => {
    const prompt = `Please inspect why auth fails with token ${token} in CI.`
    const detected = detectPastedSecrets(prompt)
    expect(detected.kinds).toEqual([kind])
    expect(detected.matches).toHaveLength(1)

    const redacted = redactPastedSecrets(prompt)
    expect(redacted.redactedCount).toBe(1)
    expect(redacted.kinds).toEqual([kind])
    expect(redacted.text).toBe(
      `Please inspect why auth fails with token ${secretPlaceholder(kind)} in CI.`
    )
    expect(redacted.text).not.toContain(token)
    expect(detectPastedSecrets(redacted.text).matches).toHaveLength(0)
  })

  it('detects all Slack token prefixes (xoxb, xoxa, xoxp, xoxr, xoxs)', () => {
    for (const prefix of ['xoxb', 'xoxa', 'xoxp', 'xoxr', 'xoxs']) {
      const token = `${prefix}-1234567890-abcdefghij`
      const result = detectPastedSecrets(`SLACK=${token}`)
      expect(result.kinds).toEqual(['SLACK_TOKEN'])
    }
  })

  it('detects full and truncated PEM private key blocks and round-trips cleanly', () => {
    const full = `Here is the cert:\n${PEM_KEY}\nThanks!`
    const detected = detectPastedSecrets(full)
    expect(detected.kinds).toEqual(['PRIVATE_KEY'])
    const redacted = redactPastedSecrets(full)
    expect(redacted.text).toBe('Here is the cert:\n<REDACTED_PRIVATE_KEY>\nThanks!')
    expect(detectPastedSecrets(redacted.text).matches).toHaveLength(0)

    const truncated = '-----BEGIN OPENSSH PRIVATE KEY-----\nabcdef'
    expect(detectPastedSecrets(truncated).kinds).toEqual(['PRIVATE_KEY'])
  })

  it('detects NAME=value secret assignments and preserves variable names on redaction', () => {
    const envBlock = [
      'DATABASE_PASSWORD=s3cr3t_db_value_99',
      'export STRIPE_SECRET_KEY="live_value_abcdef123456"',
      "WEBHOOK_SECRET='whsec_1234567890abcdef' # inline comment",
      'NODE_ENV=production',
      'PORT=3000'
    ].join('\n')

    const detected = detectPastedSecrets(envBlock)
    expect(detected.kinds).toEqual(['ENV_SECRET'])
    expect(detected.matches).toHaveLength(3)

    const redacted = redactPastedSecrets(envBlock)
    expect(redacted.text).toBe(
      [
        'DATABASE_PASSWORD=<REDACTED_ENV_SECRET>',
        'export STRIPE_SECRET_KEY="<REDACTED_ENV_SECRET>"',
        "WEBHOOK_SECRET='<REDACTED_ENV_SECRET>' # inline comment",
        'NODE_ENV=production',
        'PORT=3000'
      ].join('\n')
    )
    expect(detectPastedSecrets(redacted.text).matches).toHaveLength(0)
  })

  it('explicitly skips VITE_*, NEXT_PUBLIC_*, EXPO_PUBLIC_*, and PUBLIC_* env assignments', () => {
    const publicEnv = [
      'VITE_API_KEY=client_publishable_key_123456',
      'NEXT_PUBLIC_AUTH_TOKEN=browser_token_abcdef123456',
      'EXPO_PUBLIC_SECRET_KEY=mobile_public_value_123456',
      'PUBLIC_ACCESS_TOKEN=public_access_token_987654'
    ].join('\n')
    expect(detectPastedSecrets(publicEnv).matches).toHaveLength(0)
    expect(redactPastedSecrets(publicEnv)).toEqual({
      text: publicEnv,
      redactedCount: 0,
      kinds: []
    })
  })

  it('ignores placeholders, masked values, and non-boundary substrings', () => {
    const safe = [
      'API_KEY=your_api_key_here',
      'AUTH_TOKEN=placeholder_value',
      'DB_PASSWORD=************',
      'SECRET_TOKEN=$MY_ENV_SECRET',
      'ACCESS_KEY=<REDACTED_ENV_SECRET>',
      'disk-AbCdEfGhIjKlMnOpQrStUvWx1234',
      'xoxb---------------'
    ].join('\n')
    expect(detectPastedSecrets(safe).matches).toHaveLength(0)
  })

  it('prefers specific provider token kinds over generic ENV_SECRET without duplicate spans', () => {
    const line = `ANTHROPIC_API_KEY=${TOKENS.ANTHROPIC_API_KEY}`
    const result = detectPastedSecrets(line)
    expect(result.kinds).toEqual(['ANTHROPIC_API_KEY'])
    expect(result.matches).toHaveLength(1)
    expect(redactPastedSecrets(line).text).toBe('ANTHROPIC_API_KEY=<REDACTED_ANTHROPIC_API_KEY>')
  })

  it('handles 100 KB adversarial inputs in linear time without ReDoS', () => {
    const inputs = [
      '-----BEGIN PRIVATE KEY-----\n'.repeat(3_600),
      `xoxb-${'-'.repeat(100_000)}`,
      `${'a'.repeat(100_000)}`,
      `SECRET_KEY=${'x'.repeat(100_000)}`,
      `VITE_API_KEY=${'abc1234567'.repeat(10_000)}`
    ]
    const started = performance.now()
    for (const input of inputs) {
      detectPastedSecrets(input)
    }
    const elapsedMs = performance.now() - started
    expect(elapsedMs).toBeLessThan(500)
  })
})
