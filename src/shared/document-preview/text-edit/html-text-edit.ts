import { scanHtmlTextRuns, type HtmlTextRun } from './html-text-runs'

/** Turns one character reference, such as `&amp;`, into what the page shows for it. */
export type DecodeCharacterReference = (reference: string) => string

/** A piece of page text and enough about its place to find it in the source. */
export type HtmlTextTarget = {
  /** Decoded text with whitespace collapsed and trimmed. */
  text: string
  /** Position among the page's runs with the same text, and how many of those there are. */
  index: number
  count: number
  /** Texts of the closest runs, nearest first, up to the first one the page shows only once. */
  before: string[]
  after: string[]
}

export type HtmlTextSplice = { start: number; removed: string; inserted: string }

/** `not-found`: a script made this text. `ambiguous`: it repeats, and page and source disagree on where. */
export type HtmlTextRefusal = 'not-found' | 'ambiguous'

export type HtmlTextLocation =
  | { ok: true; run: HtmlTextRun; runIndex: number }
  | { ok: false; reason: HtmlTextRefusal }

export type HtmlTextEditPlan =
  | { ok: true; splice: HtmlTextSplice }
  | { ok: false; reason: HtmlTextRefusal }

const CHARACTER_REFERENCE = /&(?:#\d+;?|#x[\da-f]+;?|[a-z][a-z\d]*;?)/gi
// Only HTML's own whitespace collapses; a non-breaking space is a character like any other.
const WHITESPACE = /[\t\n\f\r ]+/g
const SOURCE_UNIT = /\r\n|&(?:#\d+;?|#x[\da-f]+;?|[a-z][a-z\d]*;?)|[^]/giu

export function normalizeHtmlText(text: string): string {
  return text.replace(WHITESPACE, ' ').replace(/^ | $/g, '')
}

function cachedDecoder(decode: DecodeCharacterReference): DecodeCharacterReference {
  const known = new Map<string, string>()
  return (reference) => {
    let decoded = known.get(reference)
    if (decoded === undefined) {
      decoded = decode(reference)
      known.set(reference, decoded)
    }
    return decoded
  }
}

function runText(source: string, run: HtmlTextRun, decode: DecodeCharacterReference): string {
  return normalizeHtmlText(
    source.slice(run.start, run.end).replace(CHARACTER_REFERENCE, (reference) => decode(reference))
  )
}

function neighboursMatch(
  texts: readonly { text: string }[],
  at: number,
  step: 1 | -1,
  expected: readonly string[]
): boolean {
  return expected.every((text, distance) => texts[at + step * (distance + 1)]?.text === text)
}

export function locateHtmlText(
  source: string,
  target: HtmlTextTarget,
  decodeReference: DecodeCharacterReference
): HtmlTextLocation {
  const decode = cachedDecoder(decodeReference)
  const texts = scanHtmlTextRuns(source).flatMap((run, runIndex) => {
    const text = runText(source, run, decode)
    return text ? [{ run, runIndex, text }] : []
  })
  const matches = texts.flatMap((entry, at) => (entry.text === target.text ? [at] : []))
  if (matches.length === 0) {
    return { ok: false, reason: 'not-found' }
  }
  const at = matches[target.index]
  if (at === undefined || matches.length !== target.count) {
    return { ok: false, reason: 'ambiguous' }
  }
  // A page script may have reordered repeated text, so its surroundings must agree as well.
  if (
    matches.length > 1 &&
    !(neighboursMatch(texts, at, -1, target.before) && neighboursMatch(texts, at, 1, target.after))
  ) {
    return { ok: false, reason: 'ambiguous' }
  }
  return { ok: true, run: texts[at].run, runIndex: texts[at].runIndex }
}

export function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\u00a0/g, '&nbsp;')
}

type SourceUnit = { text: string; start: number; end: number }

/** The run as characters the page shows, each with the source it came from. */
function readUnits(
  source: string,
  run: HtmlTextRun,
  keepSpaces: boolean,
  decode: DecodeCharacterReference
): SourceUnit[] {
  const units: SourceUnit[] = []
  for (const match of source.slice(run.start, run.end).matchAll(SOURCE_UNIT)) {
    const [raw] = match
    const start = run.start + match.index
    const end = start + raw.length
    const decoded = raw.length > 1 && raw[0] === '&' ? decode(raw) : raw.replace(/\r\n?/, '\n')
    const isSpace = /^[\t\n\f\r ]$/.test(decoded)
    const last = units.at(-1)
    if (isSpace && !keepSpaces && last?.text === ' ') {
      last.end = end
    } else {
      units.push({ text: isSpace && !keepSpaces ? ' ' : decoded, start, end })
    }
  }
  return units
}

const isSpaceUnit = (unit: SourceUnit | undefined): boolean =>
  unit !== undefined && /^[\t\n\f\r ]$/.test(unit.text)

function applySplice(source: string, splice: HtmlTextSplice): string {
  return (
    source.slice(0, splice.start) +
    splice.inserted +
    source.slice(splice.start + splice.removed.length)
  )
}

/** Applies a splice only where its old text still stands. */
export function applyHtmlTextSplice(source: string, splice: HtmlTextSplice): string | null {
  return source.startsWith(splice.removed, splice.start) ? applySplice(source, splice) : null
}

export function invertHtmlTextSplice(splice: HtmlTextSplice): HtmlTextSplice {
  return { start: splice.start, removed: splice.inserted, inserted: splice.removed }
}

/**
 * Plans the smallest source change that makes the target read `newText`; every byte outside the
 * changed characters stays. `keepSpaces` is for preformatted text, where line breaks show.
 */
export function planHtmlTextEdit(args: {
  source: string
  target: HtmlTextTarget
  newText: string
  keepSpaces: boolean
  decode: DecodeCharacterReference
}): HtmlTextEditPlan {
  const { source, target, keepSpaces } = args
  const decode = cachedDecoder(args.decode)
  const located = locateHtmlText(source, target, decode)
  if (!located.ok) {
    return located
  }
  const units = readUnits(source, located.run, keepSpaces, decode)
  let first = 0
  let last = units.length
  while (isSpaceUnit(units[first])) {
    first += 1
  }
  while (last > first && isSpaceUnit(units[last - 1])) {
    last -= 1
  }
  let text = args.newText.replace(/\r\n?/g, '\n')
  if (!keepSpaces) {
    text = text.replace(WHITESPACE, ' ')
    // The source's own surrounding whitespace already gives the gap.
    text = first > 0 ? text.replace(/^ /, '') : text
    text = last < units.length ? text.replace(/ $/, '') : text
  }
  const core = units.slice(first, last)
  let head = 0
  let headLength = 0
  while (head < core.length && text.startsWith(core[head].text, headLength)) {
    headLength += core[head].text.length
    head += 1
  }
  let tail = core.length
  let tailLength = text.length
  while (
    tail > head &&
    tailLength - core[tail - 1].text.length >= headLength &&
    text.endsWith(core[tail - 1].text, tailLength)
  ) {
    tail -= 1
    tailLength -= core[tail].text.length
  }
  const eol = source.includes('\r\n') ? '\r\n' : '\n'
  const encode = (value: string): string => escapeHtmlText(value).replace(/\n/g, eol)
  const spliceOf = (start: number, end: number, inserted: string): HtmlTextSplice => ({
    start,
    removed: source.slice(start, end),
    inserted
  })
  const coreStart = core[0].start
  const coreEnd = core.at(-1)?.end ?? coreStart
  const changeStart = core[head]?.start ?? coreEnd
  const changeEnd = tail > head ? core[tail - 1].end : changeStart
  const smallest = spliceOf(changeStart, changeEnd, encode(text.slice(headLength, tailLength)))
  // A kept bare `&` or `<` can join with typed letters into a reference or a tag; then rewrite the whole run.
  const reads = (splice: HtmlTextSplice): boolean => {
    const { start, end } = located.run
    const written = applySplice(source, splice).slice(
      start,
      end + splice.inserted.length - splice.removed.length
    )
    const whole = { start: 0, end: written.length }
    const scanned = scanHtmlTextRuns(written)
    return (
      (written === '' || (scanned.length === 1 && scanned[0].end === whole.end)) &&
      runText(written, whole, decode) === normalizeHtmlText(text)
    )
  }
  return {
    ok: true,
    splice: reads(smallest) ? smallest : spliceOf(coreStart, coreEnd, encode(text))
  }
}
