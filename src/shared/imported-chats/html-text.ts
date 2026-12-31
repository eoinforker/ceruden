import { IMPORTED_CHAT_LIMITS } from './types'

const NAMED_ENTITIES: Readonly<Record<string, string>> = Object.assign(Object.create(null), {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' '
})

const IGNORED_TAGS = new Set(['script', 'style', 'head', 'noscript', 'svg', 'iframe', 'template'])
const BLOCK_CLOSE_TAGS = new Set([
  'p',
  'div',
  'section',
  'article',
  'li',
  'tr',
  'pre',
  'blockquote',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6'
])

/** Lowercases ASCII A-Z 1:1 so UTF-16 offsets stay aligned with the source (e.g. Turkish İ). */
export function toAsciiLowerCase(input: string): string {
  return input.replace(/[A-Z]+/g, (chunk) => chunk.toLowerCase())
}

function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x?[0-9a-fA-F]{1,7}|[a-zA-Z]{2,8});/g, (match, body: string) => {
    if (body.startsWith('#')) {
      const code =
        body.startsWith('#x') || body.startsWith('#X')
          ? Number.parseInt(body.slice(2), 16)
          : Number.parseInt(body.slice(1), 10)
      if (Number.isInteger(code) && code >= 0x09 && code <= 0x10ffff) {
        if (code >= 0xd800 && code <= 0xdfff) {
          return ''
        }
        return String.fromCodePoint(code)
      }
      return ''
    }
    const key = toAsciiLowerCase(body)
    return Object.hasOwn(NAMED_ENTITIES, key) ? NAMED_ENTITIES[key] : match
  })
}

function isTagNameBoundary(code: number): boolean {
  return (
    code === 0x3e /* > */ ||
    code === 0x2f /* / */ ||
    code === 0x20 ||
    code === 0x09 ||
    code === 0x0a ||
    code === 0x0c ||
    code === 0x0d
  )
}

function findClosingTagEnd(lower: string, tagName: string, from: number): number {
  const closeMarker = `</${tagName}`
  let searchFrom = from
  while (searchFrom < lower.length) {
    const closeIdx = lower.indexOf(closeMarker, searchFrom)
    if (closeIdx === -1) {
      return lower.length
    }
    const after = closeIdx + closeMarker.length
    if (after >= lower.length) {
      return lower.length
    }
    if (isTagNameBoundary(lower.charCodeAt(after))) {
      const closeGt = lower.indexOf('>', after)
      return closeGt === -1 ? lower.length : closeGt + 1
    }
    searchFrom = after
  }
  return lower.length
}

function stripTrailingHorizontalWhitespace(input: string): string {
  const parts: string[] = []
  let lineStart = 0
  for (let i = 0; i <= input.length; i++) {
    if (i < input.length && input.charCodeAt(i) !== 0x0a) {
      continue
    }
    let end = i
    while (end > lineStart) {
      const code = input.charCodeAt(end - 1)
      if (code !== 0x20 && code !== 0x09) {
        break
      }
      end--
    }
    if (end > lineStart) {
      parts.push(input.slice(lineStart, end))
    }
    if (i < input.length) {
      parts.push('\n')
    }
    lineStart = i + 1
  }
  return parts.join('')
}

/** Linear-time, DOM-free HTML-to-text stripper that skips script/style blocks without ReDoS. */
export function stripHtmlBounded(
  html: string,
  maxChars = IMPORTED_CHAT_LIMITS.maxChatBytes
): string {
  const limit = Math.min(html.length, maxChars)
  const lower = toAsciiLowerCase(html.slice(0, limit))
  const out: string[] = []
  let i = 0
  while (i < limit) {
    const lt = html.indexOf('<', i)
    if (lt === -1 || lt >= limit) {
      out.push(html.slice(i, limit))
      break
    }
    if (lt > i) {
      out.push(html.slice(i, lt))
    }
    if (lower.startsWith('<!--', lt)) {
      const endComment = lower.indexOf('-->', lt + 4)
      i = endComment === -1 ? limit : endComment + 3
      continue
    }
    const gt = html.indexOf('>', lt + 1)
    if (gt === -1 || gt >= limit) {
      break
    }
    const rawTag = lower.slice(lt + 1, gt).trim()
    const isClosing = rawTag.startsWith('/')
    const nameBody = isClosing ? rawTag.slice(1).trimStart() : rawTag
    let nameEnd = 0
    while (nameEnd < nameBody.length && /[a-z0-9-]/.test(nameBody[nameEnd])) {
      nameEnd++
    }
    const tagName = nameBody.slice(0, nameEnd)
    if (!isClosing && IGNORED_TAGS.has(tagName) && !rawTag.endsWith('/')) {
      i = findClosingTagEnd(lower, tagName, gt + 1)
      continue
    }
    if (tagName === 'br' || (isClosing && BLOCK_CLOSE_TAGS.has(tagName))) {
      out.push('\n')
    } else if (!isClosing && tagName === 'li') {
      out.push('\n- ')
    }
    i = gt + 1
  }
  const normalized = decodeHtmlEntities(out.join('')).replace(/\r\n/g, '\n')
  return stripTrailingHorizontalWhitespace(normalized)
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}
