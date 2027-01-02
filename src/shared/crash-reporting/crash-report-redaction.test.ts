import { expect, it } from 'vitest'
import {
  containsSecretLike,
  redactSecretLike,
  sanitizeCrashReportBreadcrumbs,
  sanitizeCrashReportDetails,
  sanitizeCrashReportString
} from './crash-report-redaction'

it('redacts env-style secret assignments whose key word has a prefix', () => {
  expect(
    redactSecretLike(
      'NOTION_TOKEN=ntn_abc123 MY_API_KEY=k1 DB_PASSWORD=p AWS_SECRET_ACCESS_KEY=s private_key: pk access-key=ak'
    )
  ).toBe(
    'NOTION_TOKEN=[redacted] MY_API_KEY=[redacted] DB_PASSWORD=[redacted] AWS_SECRET_ACCESS_KEY=[redacted] private_key=[redacted] access-key=[redacted]'
  )
})

it('leaves prose and non-secret assignments alone', () => {
  const text =
    'max_tokens=4096 used; MY_TOKEN_COUNT is 3; sort_key=name; mytoken=abc; the secret is out'
  expect(redactSecretLike(text)).toBe(text)
})

it('redacts Slack xoxe- refresh tokens', () => {
  expect(redactSecretLike('refresh xoxe-1-made-up-example-token')).toBe('refresh [redacted-secret]')
})

it('redacts Bearer tokens across header, quoted, unquoted, assignment-overlap, and multiline forms', () => {
  const token = 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6'
  expect(containsSecretLike(`Authorization: Bearer ${token}`)).toBe(true)
  expect(redactSecretLike(`Authorization: Bearer ${token}`)).toBe(
    'Authorization: [redacted-secret]'
  )
  expect(sanitizeCrashReportString(`Authorization: Bearer ${token}`)).toBe(
    'Authorization: [redacted-secret]'
  )
  for (const input of [
    `access_token: Bearer ${token}`,
    `access_token: "Bearer ${token}"`,
    `access_token='Bearer ${token}'`
  ]) {
    expect(redactSecretLike(input)).toBe('access_token=[redacted]')
    expect(sanitizeCrashReportString(input)).toBe('access_token=[redacted]')
  }
  const overlapping = 'Authorization: Bearer ANTHROPIC_AUTH_TOKEN=opaqueCredentialValue42'
  expect(redactSecretLike(overlapping)).not.toContain('opaqueCredentialValue42')
  expect(sanitizeCrashReportString(overlapping)).not.toContain('opaqueCredentialValue42')

  const multiline = 'access_token: Bearer\nsafe text'
  expect(redactSecretLike(multiline)).toBe('access_token=[redacted]\nsafe text')
  expect(sanitizeCrashReportString(multiline)).toBe('access_token=[redacted]\nsafe text')
})

it('redacts unclosed quoted secret assignments through EOL/EOF while preserving closed-quote boundaries', () => {
  expect(redactSecretLike('PASSWORD="first second secr')).toBe('PASSWORD=[redacted]')
  expect(redactSecretLike("PASSWORD='first second secr")).toBe('PASSWORD=[redacted]')
  expect(redactSecretLike('\\"PASSWORD\\":\\"first second secr')).toBe('\\"PASSWORD=[redacted]')
  expect(redactSecretLike('\\"PASSWORD\\":\\"first second secr\\')).toBe('\\"PASSWORD=[redacted]')
  expect(redactSecretLike('PASSWORD="first second secr\nsafe next line')).toBe(
    'PASSWORD=[redacted]\nsafe next line'
  )
  expect(redactSecretLike("PASSWORD='first second secr\r\nsafe next line")).toBe(
    'PASSWORD=[redacted]\r\nsafe next line'
  )
  expect(redactSecretLike('\\"PASSWORD\\":\\"first second secr\nsafe next line')).toBe(
    '\\"PASSWORD=[redacted]\nsafe next line'
  )
  expect(redactSecretLike('password="secret" safe text')).toBe('password=[redacted] safe text')
  expect(redactSecretLike("password='secret' safe text")).toBe('password=[redacted] safe text')
  expect(redactSecretLike('\\"password\\":\\"secret\\",\\"other\\":\\"visible\\"')).toBe(
    '\\"password=[redacted],\\"other\\":\\"visible\\"'
  )
  expect(redactSecretLike('password="first" token="second"')).toBe(
    'password=[redacted] token=[redacted]'
  )
  expect(redactSecretLike('PASSWORD="first \\" second secr\\')).toBe('PASSWORD=[redacted]')
  expect(redactSecretLike('PASSWORD="first \\" second secr\\\nsafe next line')).toBe(
    'PASSWORD=[redacted]\nsafe next line'
  )
  expect(redactSecretLike('PASSWORD="first \\" secret, token="second"')).toBe(
    'PASSWORD=[redacted], token=[redacted]'
  )
  expect(redactSecretLike('password="a, token=b" safe text')).toBe('password=[redacted] safe text')
})

it.each([
  {
    name: 'unquoted //wsl.localhost and //wsl$ roots',
    input: 'open //wsl.localhost/Ubuntu/home/alice/secret.txt and //wsl$/Debian/home/bob/x now',
    expected: 'open [redacted-path] and [redacted-path] now'
  },
  {
    name: "Ceruden's own //wsl/<distro> alias",
    input: 'remap //wsl/ubuntu/home/alice/repo done',
    expected: 'remap [redacted-path] done'
  },
  {
    name: 'quoted roots with spaces',
    input:
      'read "//wsl.localhost/Ubuntu/My Docs/alice/secret.txt" and \'//wsl/ubuntu/My Docs/b.txt\' done',
    expected: 'read [redacted-path] and [redacted-path] done'
  },
  {
    name: 'escaped spaces',
    input: 'read //wsl.localhost/Ubuntu/My\\ Docs/alice/secret.txt done',
    expected: 'read [redacted-path] done'
  },
  {
    name: 'label:// refusal codes',
    input: 'folder_workspace_path_missing://wsl.localhost/Ubuntu/home/alice/repo',
    expected: 'folder_workspace_path_missing:[redacted-path]'
  },
  {
    name: 'lookalike hosts and https URLs',
    input:
      'keep //wsl.localhost.example.com/share, //wslfoo/x, https://wsl.localhost.example.com/a, https://example.com//wsl.localhost/x and https://github.com/eoinforker/ceruden',
    expected:
      'keep //wsl.localhost.example.com/share, //wslfoo/x, https://wsl.localhost.example.com/a, https://example.com//wsl.localhost/x and https://github.com/eoinforker/ceruden'
  }
])('redacts forward-slash WSL paths in crash reports: $name', ({ input, expected }) => {
  const once = sanitizeCrashReportString(input)
  expect(once).toBe(expected)
  expect(sanitizeCrashReportString(once)).toBe(once)
})

it('caps without splitting an emoji that straddles the limit', () => {
  const sanitized = sanitizeCrashReportString(`${'a'.repeat(239)}\u{1F600}tail`)

  expect(sanitized).toBe(`${'a'.repeat(239)}...`)
})

it('caps a breadcrumb name and origin without splitting an emoji', () => {
  const [breadcrumb] = sanitizeCrashReportBreadcrumbs([
    {
      createdAt: '2026-01-01T00:00:00.000Z',
      name: `${'a'.repeat(79)}\u{1F600}tail`,
      origin: `${'b'.repeat(79)}\u{1F600}tail`
    }
  ])!

  expect(breadcrumb.name).toBe('a'.repeat(79))
  expect(breadcrumb.origin).toBe('b'.repeat(79))
})

it.each([
  ['an unquoted uppercase scheme', 'at f (FILE:///Users/alice/secret.log)'],
  ['an unquoted mixed-case scheme', 'at f (File:///home/alice/secret.log)'],
  ['a double-quoted uppercase scheme', 'opened "FILE:///Users/alice/My Docs/a.log" ok'],
  ['a single-quoted file URL', "opened 'file:///Users/alice/My Docs/a.log' ok"],
  ['a backtick-quoted file URL', 'opened `file:///Users/alice/My Docs/a.log` ok'],
  ['a two-slash file URL', 'at f (file://Users/alice/secret.log)'],
  ['a two-slash Windows file URL', 'at f (file://C:/Users/alice/secret.log)'],
  ['a backslash-separated file URL', 'at f (file://\\Users\\alice\\secret.log)'],
  ['a localhost authority', 'at f (file://localhost/Users/alice/secret.log)'],
  ['a host/share authority', 'at f (file://nas.corp.local/finance/alice/pay.xlsx)']
])('redacts file:// URLs: %s', (_case, value) => {
  expect(sanitizeCrashReportString(value, 4_000)).not.toContain('alice')
})

it.each([
  [
    'darwin',
    'at _i (file:///Users/alice/Ceruden.app/out/renderer/assets/Terminal-CHo8p2a1.js:1:7269)'
  ],
  ['linux', 'at _i (file:///home/alice/.local/share/ceruden/assets/client-CXJwj0PF.js:8:27510)'],
  [
    'win32 URL',
    'at _i (file:///C:/Users/alice/AppData/ceruden/assets/Terminal-CHo8p2a1.js:1:7269)'
  ],
  ['win32 backslash', 'at _i (C:\\Users\\alice\\AppData\\ceruden\\Terminal-CHo8p2a1.js:1:7269)']
])('redacts a %s stack frame whole', (_platform, frame) => {
  expect(sanitizeCrashReportString(frame, 4_000)).toBe('at _i ([redacted-path])')
})

it('leaves bare file:// in prose alone and does not cross newlines in quoted file URLs', () => {
  const prose = 'use the file:// scheme for local paths'
  expect(sanitizeCrashReportString(prose, 4_000)).toBe(prose)

  const multiline = sanitizeCrashReportString('"file:///Users/alice/a.log\nkeep this line"', 4_000)
  expect(multiline).toContain('keep this line')
  expect(multiline).not.toContain('alice')
})

it.each([
  [
    'JWT',
    [
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9',
      'eyJzdWIiOiJ1c2VyXzEyMyJ9',
      'SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c'
    ].join('.')
  ],
  ['AWS ASIA temp key', ['ASIA', 'IOSFODNN7EXAMPLE'].join('')],
  ['AWS AIDA key', ['AIDA', 'IOSFODNN7EXAMPLE'].join('')],
  ['AWS AROA key', ['AROA', 'IOSFODNN7EXAMPLE'].join('')],
  ['AWS AIPA key', ['AIPA', 'IOSFODNN7EXAMPLE'].join('')],
  ['Google API key', ['AIza', 'SyDaGmWKa4JsXZ-HjGw7ISLn_3namBGewQe'].join('')],
  ['Google OAuth token', ['ya29', 'a0AfH6SMBx-fake-oauth-access-token-12345'].join('.')],
  ['HTTP Basic auth', ['Basic', 'dXNlcjpzdXBlcl9zZWNyZXQ='].join(' ')],
  ['Stripe restricted live key', ['rk', 'live', '51H8xYzAbCdEfGhIjKlMnOpQr'].join('_')],
  ['Webhook secret', ['whsec', '1234567890abcdef1234567890abcdef'].join('_')],
  ['npm token', ['npm', 'AbCdEfGhIjKlMnOpQrStUvWxYz0123456789'].join('_')],
  ['PyPI token', ['pypi', 'AgEIcHlwaS5vcmcCJDEyMzQ1Njc4'].join('-')],
  ['HuggingFace token', ['hf', 'AbCdEfGhIjKlMnOpQrStUvWxYz123456'].join('_')],
  [
    'SendGrid key',
    ['SG', 'abcdefghijklmnopqrstuv', '0123456789abcdefghijklmnopqrstuvwxyzABCDEFG'].join('.')
  ],
  ['xAI key', ['xai', 'AbCdEfGhIjKlMnOpQrStUvWxYz123456'].join('-')]
])('redacts %s secret patterns in crash reports', (_label, secret) => {
  const sample = `request failed with ${secret} during sync`
  expect(containsSecretLike(sample)).toBe(true)
  expect(redactSecretLike(sample)).toBe('request failed with [redacted-secret] during sync')
  expect(sanitizeCrashReportString(sample)).toBe(
    'request failed with [redacted-secret] during sync'
  )
})

it('redacts sensitive credential detail keys regardless of value shape while keeping safe keys', () => {
  const sanitized = sanitizeCrashReportDetails({
    accessToken: 'opaque-value-1',
    client_secret: 'opaque-value-2',
    password: 'opaque-value-3',
    passwd: 'opaque-value-4',
    cookie: 'sid=opaque-value-5',
    apiKey: 'opaque-value-6',
    api_key: 'opaque-value-7',
    authorization: 'Custom opaque-value-8',
    auth: 12345,
    credential: true,
    privateKey: 'opaque-value-9',
    sessionId: 'sess-opaque-10',
    session_id: 'sess-opaque-11',
    nullableSecret: null,
    filePath: '/Users/alice/project/file.ts',
    exitCode: 1,
    reason: 'crashed'
  })

  for (const key of [
    'accessToken',
    'client_secret',
    'password',
    'passwd',
    'cookie',
    'apiKey',
    'api_key',
    'authorization',
    'auth',
    'credential',
    'privateKey',
    'sessionId',
    'session_id'
  ]) {
    expect(sanitized[key], key).toBe('[redacted-secret]')
  }
  expect(sanitized.nullableSecret).toBeNull()
  expect(sanitized.filePath).toBe('[redacted-path]')
  expect(sanitized.exitCode).toBe(1)
  expect(sanitized.reason).toBe('crashed')
})
