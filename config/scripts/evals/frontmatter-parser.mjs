// Strict CRLF-safe YAML-subset frontmatter parser for Ceruden checkpoint evals.
// Uses null-prototype result objects, rejects `__proto__`, duplicate/unknown keys, and inline ` #`.

const KEY_RE = /^([A-Za-z_][A-Za-z0-9_-]*)\s*:(.*)$/
const DQ_ESCAPES = { n: '\n', r: '\r', t: '\t', '"': '"', '\\': '\\' }

function parseDoubleQuoted(raw, lineNo) {
  let out = ''
  for (let i = 1; i < raw.length; i += 1) {
    const ch = raw[i]
    if (ch === '\\') {
      const next = raw[i + 1]
      if (next === undefined || !Object.hasOwn(DQ_ESCAPES, next)) {
        throw new Error(`Frontmatter line ${lineNo}: invalid escape "\\${next ?? ''}"`)
      }
      out += DQ_ESCAPES[next]
      i += 1
    } else if (ch === '"') {
      if (i !== raw.length - 1) {
        throw new Error(`Frontmatter line ${lineNo}: unexpected trailing characters after quote`)
      }
      return out
    } else {
      out += ch
    }
  }
  throw new Error(`Frontmatter line ${lineNo}: unterminated double-quoted string`)
}

function parseSingleQuoted(raw, lineNo) {
  let out = ''
  for (let i = 1; i < raw.length; i += 1) {
    if (raw[i] !== "'") {
      out += raw[i]
    } else if (raw[i + 1] === "'") {
      out += "'"
      i += 1
    } else {
      if (i !== raw.length - 1) {
        throw new Error(`Frontmatter line ${lineNo}: unexpected trailing characters after quote`)
      }
      return out
    }
  }
  throw new Error(`Frontmatter line ${lineNo}: unterminated single-quoted string`)
}

function advanceQuoted(text, i, quote) {
  const ch = text[i]
  if (quote === '"') {
    return ch === '\\' ? { next: i + 1, quote } : { next: i, quote: ch === '"' ? null : quote }
  }
  if (ch === "'") {
    return text[i + 1] === "'" ? { next: i + 1, quote } : { next: i, quote: null }
  }
  return { next: i, quote }
}

function splitInlineList(inner, lineNo) {
  if (inner.trim() === '') {
    return []
  }
  const items = []
  let start = 0
  let quote = null
  let atStart = true
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i]
    if (quote !== null) {
      const step = advanceQuoted(inner, i, quote)
      i = step.next
      quote = step.quote
    } else if (atStart && (ch === ' ' || ch === '\t')) {
      continue
    } else if (atStart && (ch === '"' || ch === "'")) {
      quote = ch
      atStart = false
    } else if (ch === ',') {
      items.push(parseScalar(inner.slice(start, i).trim(), lineNo))
      start = i + 1
      atStart = true
    } else if (ch === '[' || ch === ']') {
      throw new Error(`Frontmatter line ${lineNo}: unexpected bracket "${ch}" in inline list`)
    } else {
      atStart = false
    }
  }
  if (quote !== null) {
    throw new Error(`Frontmatter line ${lineNo}: unterminated quote in inline list`)
  }
  items.push(parseScalar(inner.slice(start).trim(), lineNo))
  return items
}

function parseScalar(raw, lineNo) {
  if (raw.length === 0) {
    throw new Error(`Frontmatter line ${lineNo}: empty value`)
  }
  if (raw.startsWith('"')) {
    return parseDoubleQuoted(raw, lineNo)
  }
  if (raw.startsWith("'")) {
    return parseSingleQuoted(raw, lineNo)
  }
  if (raw.startsWith('[')) {
    if (!raw.endsWith(']')) {
      throw new Error(`Frontmatter line ${lineNo}: unterminated inline list`)
    }
    return splitInlineList(raw.slice(1, -1), lineNo)
  }
  if (/(?:^|[ \t])#/.test(raw)) {
    throw new Error(`Frontmatter line ${lineNo}: inline comments (" #") are not allowed`)
  }
  if (raw === 'true' || raw === 'false') {
    return raw === 'true'
  }
  if (raw === 'null') {
    return null
  }
  if (/^-?\d+(?:\.\d+)?$/.test(raw)) {
    const parsed = Number(raw)
    return Number.isFinite(parsed) ? parsed : raw
  }
  return raw
}

/** Strict CRLF-safe YAML-subset frontmatter parser; rejects duplicate/unknown keys and ` #`. */
export function parseFrontmatter(markdown, allowedKeys = null) {
  const lines = (markdown.startsWith('\uFEFF') ? markdown.slice(1) : markdown).split(/\r?\n/)
  if (lines[0] !== '---') {
    throw new Error('Missing opening "---" frontmatter delimiter on line 1')
  }
  const closeIndex = lines.indexOf('---', 1)
  if (closeIndex === -1) {
    throw new Error('Missing closing "---" frontmatter delimiter')
  }
  const data = Object.create(null)
  for (let i = 1; i < closeIndex;) {
    const line = lines[i]
    const lineNo = i + 1
    if (line.trim() === '' || line.trim().startsWith('#')) {
      i += 1
      continue
    }
    if (/^\s/.test(line)) {
      throw new Error(`Frontmatter line ${lineNo}: unexpected indentation`)
    }
    const match = KEY_RE.exec(line)
    if (!match) {
      throw new Error(`Frontmatter line ${lineNo}: expected "key: value"`)
    }
    const [, key, rawRest] = match
    if (key === '__proto__') {
      throw new Error(`Frontmatter line ${lineNo}: forbidden key "__proto__"`)
    }
    if (Object.hasOwn(data, key)) {
      throw new Error(`Frontmatter line ${lineNo}: duplicate key "${key}"`)
    }
    if (allowedKeys && !allowedKeys.has(key)) {
      throw new Error(`Frontmatter line ${lineNo}: unknown key "${key}"`)
    }
    const rest = rawRest.trim()
    if (rest.length > 0) {
      data[key] = parseScalar(rest, lineNo)
      i += 1
      continue
    }
    const items = []
    for (i += 1; i < closeIndex; i += 1) {
      const trimmed = lines[i].trim()
      if (trimmed === '' || trimmed.startsWith('#')) {
        continue
      }
      const itemMatch = /^\s*-\s+(.+)$/.exec(lines[i])
      if (!itemMatch) {
        break
      }
      items.push(parseScalar(itemMatch[1].trim(), i + 1))
    }
    if (items.length === 0) {
      throw new Error(`Frontmatter line ${lineNo}: key "${key}" has no value`)
    }
    data[key] = items
  }
  return {
    data,
    body: lines
      .slice(closeIndex + 1)
      .join('\n')
      .trim()
  }
}
