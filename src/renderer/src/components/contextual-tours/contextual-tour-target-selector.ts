/** Split a comma-separated CSS selector list while ignoring commas inside quotes, brackets, or parens. */
export function splitContextualTourSelectorList(selector: string): string[] {
  const parts: string[] = []
  let depthParen = 0
  let depthBracket = 0
  let quote: '"' | "'" | null = null
  let escaped = false
  let start = 0
  for (let i = 0; i < selector.length; i += 1) {
    const ch = selector[i]
    if (escaped) {
      escaped = false
      continue
    }
    if (ch === '\\') {
      escaped = true
      continue
    }
    if (quote) {
      if (ch === quote) {
        quote = null
      }
      continue
    }
    if (ch === '"' || ch === "'") {
      quote = ch
    } else if (ch === '(') {
      depthParen += 1
    } else if (ch === ')') {
      depthParen = Math.max(0, depthParen - 1)
    } else if (ch === '[') {
      depthBracket += 1
    } else if (ch === ']') {
      depthBracket = Math.max(0, depthBracket - 1)
    } else if (ch === ',' && depthParen === 0 && depthBracket === 0) {
      const part = selector.slice(start, i).trim()
      if (part) {
        parts.push(part)
      }
      start = i + 1
    }
  }
  const tail = selector.slice(start).trim()
  if (tail) {
    parts.push(tail)
  }
  return parts
}

/** Query comma-separated fallback selectors in priority order rather than DOM document order. */
export function queryContextualTourTargetCandidates(
  selector: string,
  queryRoot: ParentNode | null
): Element[] | null {
  if (!queryRoot) {
    return []
  }
  const parts = splitContextualTourSelectorList(selector)
  if (parts.length === 0) {
    return []
  }
  try {
    const ordered: Element[] = []
    const seen = new Set<Element>()
    for (const part of parts) {
      const matches =
        typeof queryRoot.querySelectorAll === 'function'
          ? Array.from(queryRoot.querySelectorAll(part))
          : queryRoot.querySelector(part)
            ? [queryRoot.querySelector(part)!]
            : []
      for (const element of matches) {
        if (!seen.has(element)) {
          seen.add(element)
          ordered.push(element)
        }
      }
    }
    return ordered
  } catch {
    return null
  }
}
