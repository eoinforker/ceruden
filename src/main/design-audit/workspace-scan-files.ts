// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import type { Dirent } from 'node:fs'
import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { inferSemanticContrastPairs } from './dtcg-pairs'
import type { DtcgContrastCheck } from './token-types'
import { checkWcagContrast } from './wcag-contrast'
import { IGNORED_DIRS, UI_FILE_EXTS } from './workspace-scan-types'

export async function collectUiFiles(rootDir: string, maxFiles: number): Promise<string[]> {
  const results: string[] = []
  const queue: string[] = [rootDir]
  while (queue.length > 0 && results.length < maxFiles) {
    const dir = queue.shift()!
    let entries: Dirent[]
    try {
      entries = await fs.readdir(dir, { withFileTypes: true })
    } catch {
      continue
    }
    entries.sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      if (results.length >= maxFiles) {
        break
      }
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.has(entry.name) && !entry.name.startsWith('.')) {
          queue.push(path.join(dir, entry.name))
        }
        continue
      }
      if (entry.isFile() && UI_FILE_EXTS.has(path.extname(entry.name).toLowerCase())) {
        results.push(path.join(dir, entry.name))
      }
    }
  }
  return results
}

/**
 * Extract a JSX/HTML opening tag starting at `startCol` on `lines[startLine]`,
 * tracking `{...}` expressions and string literals so `=>` arrows do not cut it off early.
 */
export function extractOpeningTag(
  lines: readonly string[],
  startLine: number,
  startCol: number,
  maxLookaheadLines = 6
): { tagText: string; endLine: number; endCol: number } {
  let braceDepth = 0
  let quote: "'" | '"' | '`' | null = null
  let escaped = false
  let tagText = ''
  const limitLine = Math.min(lines.length - 1, startLine + maxLookaheadLines)

  for (let lineIdx = startLine; lineIdx <= limitLine; lineIdx++) {
    const text = lines[lineIdx]!
    const colStart = lineIdx === startLine ? startCol : 0
    for (let col = colStart; col < text.length; col++) {
      const ch = text[col]!
      tagText += ch
      if (escaped) {
        escaped = false
        continue
      }
      if (quote) {
        if (ch === '\\') {
          escaped = true
        } else if (ch === quote) {
          quote = null
        }
        continue
      }
      if (ch === "'" || ch === '"' || ch === '`') {
        quote = ch
        continue
      }
      if (ch === '{') {
        braceDepth += 1
        continue
      }
      if (ch === '}' && braceDepth > 0) {
        braceDepth -= 1
        continue
      }
      if (ch === '>' && braceDepth === 0) {
        return { tagText, endLine: lineIdx, endCol: col + 1 }
      }
    }
    tagText += ' '
  }
  return { tagText, endLine: limitLine, endCol: lines[limitLine]!.length }
}

export function isNonColorHexContext(lineText: string, matchIndex: number): boolean {
  const before = lineText.slice(Math.max(0, matchIndex - 8), matchIndex)
  return /(?:href|id|for|to|src)\s*=\s*["']$/i.test(before)
}

export function evaluateCssTokenAutoContrast(
  scopedTokens: Map<string, Map<string, string>>
): DtcgContrastCheck[] {
  const checks: DtcgContrastCheck[] = []
  const MAX_CHECKS = 16

  for (const [scopeKey, vars] of scopedTokens.entries()) {
    const inferredPairs = inferSemanticContrastPairs(
      [...vars.keys()].map((varName) => ({ id: varName, scope: scopeKey })),
      MAX_CHECKS - checks.length
    )
    for (const pair of inferredPairs) {
      if (checks.length >= MAX_CHECKS) {
        return checks
      }
      const fgHex = vars.get(pair.foreground)
      const bgHex = vars.get(pair.background)
      if (!fgHex || !bgHex) {
        continue
      }
      const result = checkWcagContrast(fgHex, bgHex, 4.5)
      if (!result) {
        continue
      }
      const pass = result.aaNormal
      const label =
        scopeKey === 'default'
          ? `${pair.foreground} on ${pair.background}`
          : `[${scopeKey}] ${pair.foreground} on ${pair.background}`
      checks.push({
        label,
        foreground: result.foreground,
        background: result.background,
        ratio: result.ratio,
        pass,
        aaLarge: result.aaLarge,
        aaaNormal: result.aaaNormal,
        ...(!pass && result.suggestedFg ? { suggestedFg: result.suggestedFg } : {}),
        inferred: true
      })
    }
  }
  return checks
}
