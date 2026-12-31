const KIND_LABELS = {
  ANTHROPIC_API_KEY: 'Anthropic API key',
  OPENAI_PROJECT_KEY: 'OpenAI project key',
  OPENAI_API_KEY: 'OpenAI API key',
  GOOGLE_API_KEY: 'Google API key',
  GITHUB_TOKEN: 'GitHub token',
  GITHUB_PAT: 'GitHub fine-grained token',
  SLACK_TOKEN: 'Slack token',
  HNK_TOKEN: 'Service token',
  PRIVATE_KEY: 'Private key',
  ENV_SECRET: 'Environment secret'
} as const

export type PastedSecretKind = keyof typeof KIND_LABELS

export type PastedSecretMatch = {
  readonly kind: PastedSecretKind
  readonly label: string
  readonly start: number
  readonly end: number
  readonly placeholder: string
}

export type PastedSecretScanResult = {
  readonly matches: readonly PastedSecretMatch[]
  readonly kinds: readonly PastedSecretKind[]
  readonly labels: readonly string[]
}

const PUBLIC_PREFIXES = ['VITE_', 'NEXT_PUBLIC_', 'EXPO_PUBLIC_', 'PUBLIC_'] as const
const ENV_NAME_RE = /^[A-Z][A-Z0-9_]{2,64}$/
const SECRET_ENV_NAME_RE =
  /(?:^|_)(?:SECRET|TOKEN|PASSWORD|PASSWD|PRIVATE_KEY|API_KEY|APIKEY|ACCESS_KEY|AUTH_KEY|SIGNING_KEY|ENCRYPTION_KEY|MASTER_KEY|CLIENT_SECRET|WEBHOOK_SECRET|CREDENTIAL|CREDENTIALS)(?:_|$)/
const PEM_BEGIN_RE = /^-----BEGIN (?:[A-Z0-9]{1,20}(?: [A-Z0-9]{1,20}){0,3} )?PRIVATE KEY-----$/
const PEM_END_RE = /^-----END (?:[A-Z0-9]{1,20}(?: [A-Z0-9]{1,20}){0,3} )?PRIVATE KEY-----$/
const PLACEHOLDER_RE =
  /^(?:your[_-]|replace|changeme|example|placeholder|dummy|redacted|sample|fake_|todo$|null$|undefined$|none$|false$|true$|empty$|secret$|\*+$|x+$|\.+|_+$|#+$|-+$)/i

const TOKEN_RULES: readonly [
  PastedSecretKind,
  RegExp,
  number | undefined,
  ((token: string) => boolean) | undefined
][] = [
  ['ANTHROPIC_API_KEY', /sk-ant-[A-Za-z0-9_-]{20,}/g, undefined, undefined],
  ['OPENAI_PROJECT_KEY', /sk-proj-[A-Za-z0-9_-]{20,}/g, undefined, undefined],
  ['OPENAI_API_KEY', /sk-[A-Za-z0-9]{24,}/g, undefined, undefined],
  ['GOOGLE_API_KEY', /AIza[0-9A-Za-z_-]{35,}/g, 39, undefined],
  ['GITHUB_TOKEN', /ghp_[A-Za-z0-9]{36,}/g, 40, undefined],
  ['GITHUB_PAT', /github_pat_[A-Za-z0-9_]{20,}/g, undefined, undefined],
  [
    'SLACK_TOKEN',
    /xox[baprs]-[0-9A-Za-z-]{10,}/g,
    undefined,
    (t) => /[0-9A-Za-z]/.test(t.slice(5))
  ],
  ['HNK_TOKEN', /hnk_[0-9a-f]{32,}/g, undefined, undefined]
]

export const secretPlaceholder = (kind: PastedSecretKind): string => `<REDACTED_${kind}>`
export const secretKindLabel = (kind: PastedSecretKind): string => KIND_LABELS[kind]

const isTokenChar = (c: number): boolean =>
  (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95 || c === 45

const overlaps = (matches: readonly PastedSecretMatch[], start: number, end: number): boolean =>
  matches.some((m) => start < m.end && end > m.start)

const makeMatch = (kind: PastedSecretKind, start: number, end: number): PastedSecretMatch => ({
  kind,
  label: KIND_LABELS[kind],
  start,
  end,
  placeholder: secretPlaceholder(kind)
})

function lineEndAt(text: string, from: number): { end: number; next: number } {
  const nl = text.indexOf('\n', from)
  const raw = nl === -1 ? text.length : nl
  return {
    end: raw > from && text.charCodeAt(raw - 1) === 13 ? raw - 1 : raw,
    next: nl === -1 ? text.length : nl + 1
  }
}

function scanPemPrivateKeys(text: string, out: PastedSecretMatch[]): void {
  for (let cursor = 0; cursor < text.length;) {
    const start = text.indexOf('-----BEGIN ', cursor)
    if (start === -1) {
      break
    }
    const header = lineEndAt(text, start)
    if (header.end - start > 100 || !PEM_BEGIN_RE.test(text.slice(start, header.end))) {
      cursor = start + 11
      continue
    }
    const endPos = text.indexOf('-----END ', header.end)
    const footer = endPos === -1 ? null : lineEndAt(text, endPos)
    const spanEnd =
      footer && footer.end - endPos <= 100 && PEM_END_RE.test(text.slice(endPos, footer.end))
        ? footer.end
        : header.end
    out.push(makeMatch('PRIVATE_KEY', start, spanEnd))
    cursor = spanEnd
  }
}

function scanEnvAssignments(text: string, out: PastedSecretMatch[]): void {
  for (let lineStart = 0; lineStart < text.length;) {
    const { end: lineEnd, next } = lineEndAt(text, lineStart)
    const line = text.slice(lineStart, lineEnd)
    const stripped = line.replace(/^[ \t]*(?:export[ \t]+)?/, '')
    const eq = stripped.indexOf('=')
    const name = eq > 0 ? stripped.slice(0, eq).trimEnd() : ''
    if (
      ENV_NAME_RE.test(name) &&
      !PUBLIC_PREFIXES.some((p) => name.startsWith(p)) &&
      SECRET_ENV_NAME_RE.test(name)
    ) {
      const afterEq = stripped.slice(eq + 1)
      const leadWs = afterEq.length - afterEq.trimStart().length
      const base = lineStart + (line.length - stripped.length) + eq + 1 + leadWs
      const rawVal = afterEq.slice(leadWs)
      const q = rawVal[0]
      const close = q === '"' || q === "'" ? rawVal.indexOf(q, 1) : -1
      const quoted = close > 0
      const hash = quoted ? -1 : rawVal.search(/[ \t]#/)
      const value = quoted
        ? rawVal.slice(1, close)
        : (hash === -1 ? rawVal : rawVal.slice(0, hash)).trimEnd()
      const vStart = quoted ? base + 1 : base
      const vEnd = vStart + value.length
      const placeholder =
        value.length < 8 ||
        (value.startsWith('<') && value.endsWith('>')) ||
        value.startsWith('$') ||
        PLACEHOLDER_RE.test(value)
      if ((quoted || !/\s/.test(value)) && !placeholder && !overlaps(out, vStart, vEnd)) {
        out.push(makeMatch('ENV_SECRET', vStart, vEnd))
      }
    }
    lineStart = next
  }
}

/** Detect high-confidence pasted credentials in linear time with zero regex backtracking. */
export function detectPastedSecrets(text: string): PastedSecretScanResult {
  if (!text) {
    return { matches: [], kinds: [], labels: [] }
  }
  const matches: PastedSecretMatch[] = []
  scanPemPrivateKeys(text, matches)
  for (const [kind, pattern, exactLength, validate] of TOKEN_RULES) {
    pattern.lastIndex = 0
    for (let m = pattern.exec(text); m !== null; m = pattern.exec(text)) {
      const [token] = m
      const start = m.index
      const end = start + token.length
      const invalid =
        (exactLength !== undefined && token.length !== exactLength) ||
        (start > 0 && isTokenChar(text.charCodeAt(start - 1))) ||
        (end < text.length && isTokenChar(text.charCodeAt(end))) ||
        (validate && !validate(token)) ||
        overlaps(matches, start, end)
      if (!invalid) {
        matches.push(makeMatch(kind, start, end))
      }
    }
  }
  scanEnvAssignments(text, matches)
  matches.sort((a, b) => a.start - b.start)
  const kinds = [...new Set(matches.map((m) => m.kind))]
  return { matches, kinds, labels: kinds.map(secretKindLabel) }
}

/** Replace all detected secret tokens with `<REDACTED_KEY_KIND>` placeholders. */
export function redactPastedSecrets(text: string): {
  readonly text: string
  readonly redactedCount: number
  readonly kinds: readonly PastedSecretKind[]
} {
  const { matches, kinds } = detectPastedSecrets(text)
  if (matches.length === 0) {
    return { text, redactedCount: 0, kinds: [] }
  }
  const chunks: string[] = []
  let cursor = 0
  for (const match of matches) {
    if (match.start >= cursor) {
      chunks.push(text.slice(cursor, match.start), match.placeholder)
      cursor = match.end
    }
  }
  chunks.push(text.slice(cursor))
  return { text: chunks.join(''), redactedCount: matches.length, kinds }
}
