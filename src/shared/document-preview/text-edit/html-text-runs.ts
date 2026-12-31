/** Elements whose content the parser reads as raw characters; the page never shows it as ordinary text. */
export const HTML_RAW_TEXT_ELEMENTS = [
  'script',
  'style',
  'textarea',
  'title',
  'xmp',
  'iframe',
  'noembed',
  'noframes',
  'noscript',
  'plaintext'
] as const

export type HtmlTextRun = { start: number; end: number }

const RAW_TEXT_ELEMENTS: ReadonlySet<string> = new Set(HTML_RAW_TEXT_ELEMENTS)
const TAG_NAME = /[a-z][^\t\n\f\r />]*/iy
const ATTRIBUTE_NAME = /[^\t\n\f\r />][^\t\n\f\r />=]*/y
const ATTRIBUTE_VALUE = /[\t\n\f\r ]*=[\t\n\f\r ]*(?:"[^"]*(?:"|$)|'[^']*(?:'|$)|[^\t\n\f\r >]*)/y
const SCRIPT_MARKS = /<!--|-->|<(\/?)script(?=[\t\n\f\r />])/gi

function matchAt(pattern: RegExp, source: string, at: number): string | null {
  pattern.lastIndex = at
  return pattern.exec(source)?.[0] ?? null
}

function indexAfter(source: string, needle: string, from: number): number {
  const at = source.indexOf(needle, from)
  return at === -1 ? source.length : at + needle.length
}

/** Position after the tag's `>`; quoted attribute values may hold `<` and `>`. */
function skipTag(source: string, afterName: number): { end: number; selfClosing: boolean } {
  let at = afterName
  while (at < source.length) {
    if (source[at] === '>') {
      return { end: at + 1, selfClosing: source[at - 1] === '/' }
    }
    const name = matchAt(ATTRIBUTE_NAME, source, at)
    if (name === null) {
      at += 1
      continue
    }
    at += name.length
    at += matchAt(ATTRIBUTE_VALUE, source, at)?.length ?? 0
  }
  return { end: source.length, selfClosing: false }
}

function skipComment(source: string, at: number): number {
  const body = at + 4
  const abrupt = /^-?>/.exec(source.slice(body, body + 2))
  if (abrupt) {
    return body + abrupt[0].length
  }
  const close = /--!?>/g
  close.lastIndex = body
  return close.test(source) ? close.lastIndex : source.length
}

/** Where a script's own end tag starts; `<!-- <script>` hides the next `</script>`. */
function scriptContentEnd(source: string, from: number): number {
  let escaped = false
  let nested = false
  SCRIPT_MARKS.lastIndex = from
  for (let mark = SCRIPT_MARKS.exec(source); mark; mark = SCRIPT_MARKS.exec(source)) {
    if (mark[0] === '<!--') {
      escaped = true
    } else if (mark[0] === '-->') {
      escaped = false
      nested = false
    } else if (mark[1] !== '/') {
      nested = escaped
    } else if (nested) {
      nested = false
    } else {
      return mark.index
    }
  }
  return source.length
}

function rawContentEnd(source: string, name: string, from: number): number {
  if (name === 'plaintext') {
    return source.length
  }
  if (name === 'script') {
    return scriptContentEnd(source, from)
  }
  const close = new RegExp(`</${name}(?=[\\t\\n\\f\\r />])`, 'gi')
  close.lastIndex = from
  return close.exec(source)?.index ?? source.length
}

/** The stretches of an HTML source that become text on the page, in order. */
export function scanHtmlTextRuns(source: string): HtmlTextRun[] {
  const runs: HtmlTextRun[] = []
  let at = 0
  let runStart = 0
  let templateDepth = 0
  let foreignDepth = 0
  const closeRun = (end: number): void => {
    if (end > runStart && templateDepth === 0) {
      runs.push({ start: runStart, end })
    }
  }
  while (at < source.length) {
    const open = source.indexOf('<', at)
    if (open === -1) {
      break
    }
    const next = source[open + 1] ?? ''
    const isEndTag = next === '/'
    const name = matchAt(TAG_NAME, source, open + (isEndTag ? 2 : 1))?.toLowerCase() ?? null
    if (name === null && next !== '!' && next !== '?' && !(isEndTag && source[open + 2])) {
      at = open + 1
      continue
    }
    closeRun(open)
    if (name === null) {
      at = source.startsWith('<!--', open)
        ? skipComment(source, open)
        : foreignDepth > 0 && source.startsWith('<![CDATA[', open)
          ? indexAfter(source, ']]>', open)
          : indexAfter(source, '>', open)
      runStart = at
      continue
    }
    const tag = skipTag(source, open + (isEndTag ? 2 : 1) + name.length)
    at = tag.end
    if (name === 'template') {
      templateDepth = Math.max(0, templateDepth + (isEndTag ? -1 : 1))
    } else if ((name === 'svg' || name === 'math') && !tag.selfClosing) {
      foreignDepth = Math.max(0, foreignDepth + (isEndTag ? -1 : 1))
    } else if (!isEndTag && RAW_TEXT_ELEMENTS.has(name) && !(foreignDepth > 0 && tag.selfClosing)) {
      at = rawContentEnd(source, name, at)
    }
    runStart = at
  }
  closeRun(source.length)
  return runs
}
