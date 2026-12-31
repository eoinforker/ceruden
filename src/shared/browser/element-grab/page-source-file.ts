export type PageSourcePlace = {
  path: string
  absolute: boolean
  line: number | null
  column: number | null
}

/** Reads `src/App.tsx:11:7`; a drive letter's colon is not a line number. */
export function parsePageSource(source: string): PageSourcePlace | null {
  const found = /^(.+?)(?::(\d+))?(?::(\d+))?$/.exec(source.trim())
  if (!found) {
    return null
  }
  const path = found[1]!.replace(/\\/g, '/').replace(/^\.\//, '')
  return {
    path,
    absolute: /^(?:\/|[A-Za-z]:\/)/.test(path),
    line: found[2] ? Number(found[2]) : null,
    column: found[3] ? Number(found[3]) : null
  }
}

function sharedTail(a: readonly string[], b: readonly string[]): number {
  let count = 0
  while (count < a.length && count < b.length && a.at(-1 - count) === b.at(-1 - count)) {
    count += 1
  }
  return count
}

/**
 * Every workspace file the page's path could mean; more than one means nobody can tell.
 * Dev servers name files from their own root, which may be a folder inside the workspace, and a
 * container's full path shares only its tail with the workspace.
 */
export function matchPageSourceFiles(files: readonly string[], place: PageSourcePlace): string[] {
  const wanted = place.path.split('/').filter(Boolean)
  if (wanted.includes('..')) {
    return []
  }
  const scored = files
    .map((file) => {
      const parts = file.replace(/\\/g, '/').split('/').filter(Boolean)
      const shared = parts.includes('..') ? 0 : sharedTail(parts, wanted)
      const plausible = place.absolute
        ? shared > 1 || shared === parts.length
        : shared === wanted.length
      return { file, shared: plausible ? shared : 0 }
    })
    .filter((entry) => entry.shared > 0)
  const best = Math.max(...scored.map((entry) => entry.shared))
  return scored.filter((entry) => entry.shared === best).map((entry) => entry.file)
}
