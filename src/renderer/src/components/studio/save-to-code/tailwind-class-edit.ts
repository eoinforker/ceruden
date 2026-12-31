import { twMerge } from 'tailwind-merge'
import type { SaveRefusal } from './save-refusal'

/** Screen sizes and dark mode win over a plain class, so editing the plain one could do nothing. */
const OUTRANKS_PLAIN = /^(?:(?:max-|min-)?(?:sm|md|lg|xl|2xl)|(?:max|min)-\[.*\]|dark|@.*)$/

function splitVariants(token: string): { variants: string[]; utility: string } {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let at = 0; at < token.length; at += 1) {
    const char = token[at]
    if (char === '[' || char === '(') {
      depth += 1
    } else if (char === ']' || char === ')') {
      depth -= 1
    } else if (char === ':' && depth === 0) {
      parts.push(token.slice(start, at))
      start = at + 1
    }
  }
  return { variants: parts, utility: token.slice(start) }
}

function replaces(utility: string, old: string): boolean {
  // A size class loses to an explicit line height anyway, so that one stays.
  if (old.startsWith('leading-') && utility.startsWith('text-')) {
    return false
  }
  return twMerge(`${old} ${utility}`) === utility
}

/** Swaps the classes that set the same thing, leaving every other class and space as written. */
export function editClassList(
  written: string,
  utilities: readonly string[]
): { ok: true; classes: string } | { ok: false; refusal: SaveRefusal } {
  // Odd entries are the spaces between classes.
  const parts = written.split(/(\s+)/)
  const dropped = new Set<number>()
  for (const [at, token] of parts.entries()) {
    if (at % 2 === 1 || token === '') {
      continue
    }
    const { variants, utility: whole } = splitVariants(token)
    const forced = whole.startsWith('!') || whole.endsWith('!')
    const utility = whole.replace(/^!|!$/g, '')
    if (variants.length === 0 && !forced) {
      if (utilities.some((next) => replaces(next, utility))) {
        dropped.add(at)
      }
      continue
    }
    const outranks = variants.every((name) => OUTRANKS_PLAIN.test(name))
    if (outranks && utilities.some((next) => replaces(next, utility) || replaces(utility, next))) {
      return { ok: false, refusal: { code: 'variant', token } }
    }
  }
  const first = Math.min(...dropped)
  if (!Number.isFinite(first)) {
    const trailing = /\s*$/.exec(written)?.[0] ?? ''
    const kept = written.slice(0, written.length - trailing.length)
    return { ok: true, classes: `${kept}${kept ? ' ' : ''}${utilities.join(' ')}${trailing}` }
  }
  let classes = ''
  for (const [at, part] of parts.entries()) {
    if (at === first) {
      classes += utilities.join(' ')
    } else if (!dropped.has(at) && !(at % 2 === 1 && dropped.has(at + 1) && at + 1 !== first)) {
      classes += part
    }
  }
  return { ok: true, classes }
}
