import type { SourceAccess } from './source-access'
import type { TailwindScale, TailwindSetup } from './tailwind-utilities'

const CSS_SCALES: readonly [RegExp, TailwindScale][] = [
  [/--spacing[\w-]*\s*:/, 'spacing'],
  [/--radius[\w-]*\s*:/, 'radius'],
  [/--text-[\w-]+\s*:/, 'text'],
  [/--font-weight-[\w-]+\s*:/, 'weight'],
  [/--color-(?:white|black)\s*:|--color-\*\s*:/, 'color']
]
const CONFIG_SCALES: readonly [RegExp, TailwindScale][] = [
  [/\b(?:spacing|padding|margin|width|height|gap)\b/, 'spacing'],
  [/\bborderRadius\b/, 'radius'],
  [/\bfontSize\b/, 'text'],
  [/\bfontWeight\b/, 'weight'],
  [/\bcolors\b/, 'color']
]

function foldersAbove(path: string): string[] {
  const parts = path.split('/').slice(0, -1)
  return Array.from({ length: parts.length + 1 }, (_, at) =>
    parts.slice(0, parts.length - at).join('/')
  )
}

function tailwindVersion(manifest: string): number | null | undefined {
  try {
    const parsed: unknown = JSON.parse(manifest)
    const text = JSON.stringify(parsed)
    const found =
      /"tailwindcss":"([^"]*)"/.exec(text) ?? /"@tailwindcss\/[\w-]+":"([^"]*)"/.exec(text)
    return found ? Number(/\d+/.exec(found[1] ?? '')?.[0]) || null : undefined
  } catch {
    return undefined
  }
}

/** Null when no package.json between the file and the workspace root asks for Tailwind. */
export async function readTailwindSetup(
  access: SourceAccess,
  readText: (path: string) => Promise<string | null>,
  file: string,
  remPx: number
): Promise<TailwindSetup | null> {
  for (const folder of foldersAbove(file)) {
    const manifest = await readText(folder ? `${folder}/package.json` : 'package.json')
    const major = manifest === null ? undefined : tailwindVersion(manifest)
    if (major === undefined) {
      continue
    }
    const customised = new Set<TailwindScale>()
    const themes = [
      ...(await access.search(String.raw`--(?:spacing|radius|text-|font-weight-|color-)`, '*.css')),
      ...(await access.search(String.raw`\btheme\b`, 'tailwind.config.*'))
    ]
    for (const theme of themes) {
      const text = await readText(theme)
      for (const [pattern, scale] of theme.endsWith('.css') ? CSS_SCALES : CONFIG_SCALES) {
        if (text === null || pattern.test(text)) {
          customised.add(scale)
        }
      }
    }
    return { major, customised, remPx }
  }
  return null
}
