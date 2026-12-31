import { SourceMap } from 'node:module'

type Position = { line: number; column: number }

/** Turns a source map's own name for a file into the path a person would recognise. */
export function readableSourcePath(source: string, moduleUrl: string): string | null {
  const bundled = /^(?:webpack|turbopack):\/\/[^/]*\/(?:\[project\]\/|\.\/)?(.+)$/.exec(source)
  const cleaned = (bundled ? bundled[1]! : source).replace(/[?#].*$/, '')
  if (cleaned.startsWith('[') || cleaned.startsWith('(')) {
    return null
  }
  if (bundled) {
    return decodePath(cleaned)
  }
  let url: URL
  try {
    url = new URL(cleaned, moduleUrl)
  } catch {
    return null
  }
  if (url.protocol === 'file:') {
    return decodePath(url.pathname).replace(/^\/([A-Za-z]:)/, '$1')
  }
  const path = decodePath(url.pathname)
  // Vite serves files outside the project root under /@fs/.
  return path.startsWith('/@fs/')
    ? path.slice(4).replace(/^\/([A-Za-z]:)/, '$1')
    : path.replace(/^\//, '')
}

function decodePath(path: string): string {
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

export function isLibraryPath(path: string): boolean {
  return /(?:^|\/)(?:node_modules|\.vite|\.next)\//.test(path)
}

/** `line` and `column` are 1-based, as in a stack trace. Null when the map has nothing for that line. */
export function originalSourcePosition(
  mapJson: string,
  moduleUrl: string,
  position: Position
): string | null {
  const map = new SourceMap(JSON.parse(mapJson))
  const entry = map.findEntry(position.line - 1, position.column - 1)
  if (
    !('originalSource' in entry) ||
    !entry.originalSource ||
    entry.generatedLine !== position.line - 1
  ) {
    return null
  }
  const path = readableSourcePath(entry.originalSource, moduleUrl)
  return path && !isLibraryPath(path)
    ? `${path}:${entry.originalLine + 1}:${entry.originalColumn + 1}`
    : null
}

/** The last sourceMappingURL comment wins, as browsers read it. */
export function sourceMapReference(code: string): string | null {
  const start = code.lastIndexOf('sourceMappingURL=')
  if (start === -1) {
    return null
  }
  return /^\S+/.exec(code.slice(start + 'sourceMappingURL='.length))?.[0] ?? null
}
