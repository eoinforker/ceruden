// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { readContainedFileText } from '../security-hygiene/contained-fs'
import { isPathWithin, resolveCanonical } from '../security-hygiene/scrub-and-guards'
import { detectTokenThemeScope } from './dtcg-pairs'
import { evaluateDesignJury } from './jury'
import { parseCssColorToRgb, rgbToHex } from './wcag-contrast'
import { collectUiFiles, evaluateCssTokenAutoContrast } from './workspace-scan-files'
import {
  scanAccessibilityLine,
  scanColorAndSpacingDrift,
  scanLayoutAndCopyLine,
  type WorkspaceScanBuckets
} from './workspace-scan-line'
import {
  CSS_VAR_COLOR_DEF_RE,
  type WorkspaceDesignScan,
  type WorkspaceFinding
} from './workspace-scan-types'

const MAX_SCAN_FILE_BYTES = 128 * 1024
const DARK_SCOPE_RE =
  /\.(?:dark|theme-dark)\b|data-theme\s*=\s*["']dark["']|prefers-color-scheme\s*:\s*dark/i
const LIGHT_SCOPE_RE =
  /\.(?:light|theme-light)\b|data-theme\s*=\s*["']light["']|prefers-color-scheme\s*:\s*light/i

function scanSingleUiFile(
  rel: string,
  ext: string,
  content: string,
  cssTokens: Record<string, string>,
  scopedCssColorTokens: Map<string, Map<string, string>>,
  buckets: WorkspaceScanBuckets
): void {
  const isStylesheet = ext === '.css' || ext === '.scss'
  const lines = content.split(/\r?\n/)
  let inBlockComment = false
  let cssScope: 'default' | 'dark' | 'light' = 'default'
  let cssBraceDepth = 0

  for (let i = 0; i < lines.length; i++) {
    const lineText = lines[i]!
    const trimmed = lineText.trim()

    if (inBlockComment) {
      if (trimmed.includes('*/')) {
        inBlockComment = false
      }
      continue
    }
    if (trimmed.startsWith('/*')) {
      if (!trimmed.includes('*/')) {
        inBlockComment = true
      }
      continue
    }
    const isCommentLine = /^\s*(?:\/\/|\*|<!--)/.test(lineText)

    if (isStylesheet) {
      if (DARK_SCOPE_RE.test(lineText)) {
        cssScope = 'dark'
      } else if (LIGHT_SCOPE_RE.test(lineText)) {
        cssScope = 'light'
      }
      for (const ch of lineText) {
        if (ch === '{') {
          cssBraceDepth += 1
        } else if (ch === '}') {
          cssBraceDepth = Math.max(0, cssBraceDepth - 1)
          if (cssBraceDepth === 0) {
            cssScope = 'default'
          }
        }
      }
    }

    CSS_VAR_COLOR_DEF_RE.lastIndex = 0
    let isTokenDefLine = false
    for (const match of lineText.matchAll(CSS_VAR_COLOR_DEF_RE)) {
      const varName = match[1]!
      const rawColor = match[2]!.trim()
      cssTokens[varName] = rawColor
      isTokenDefLine = true
      const rgb = parseCssColorToRgb(rawColor, { requireOpaque: true })
      if (rgb) {
        const varScope = isStylesheet ? cssScope : detectTokenThemeScope(varName)
        const scopeKey = `${rel}:${varScope}`
        let bucket = scopedCssColorTokens.get(scopeKey)
        if (!bucket) {
          bucket = new Map()
          scopedCssColorTokens.set(scopeKey, bucket)
        }
        bucket.set(varName, rgbToHex(rgb))
      }
    }

    if (isCommentLine) {
      continue
    }
    const ctx = { rel, isStylesheet, lines, index: i, lineText, trimmed, isTokenDefLine }
    scanColorAndSpacingDrift(ctx, buckets)
    scanAccessibilityLine(ctx, buckets.missingAria)
    scanLayoutAndCopyLine(ctx, buckets)
  }
}

export async function scanWorkspaceDesignSignals(
  cwd: string,
  options?: { readonly targetPath?: string; readonly maxFiles?: number }
): Promise<WorkspaceDesignScan> {
  const rawMax = options?.maxFiles ?? 120
  const maxFiles = Number.isFinite(rawMax) ? Math.max(1, Math.min(2000, Math.floor(rawMax))) : 120
  const resolvedCwd = path.resolve(cwd)
  const canonicalCwd = await resolveCanonical(resolvedCwd)
  const targetAbs = options?.targetPath
    ? path.resolve(resolvedCwd, options.targetPath)
    : resolvedCwd

  let files: string[] = []
  if (isPathWithin(targetAbs, resolvedCwd) || isPathWithin(targetAbs, canonicalCwd)) {
    try {
      const realTarget = await fs.realpath(targetAbs)
      if (isPathWithin(realTarget, canonicalCwd)) {
        const stat = await fs.lstat(targetAbs)
        if (!stat.isSymbolicLink() || !options?.targetPath) {
          const targetStat = stat.isSymbolicLink() ? await fs.stat(realTarget) : stat
          files = targetStat.isFile()
            ? [targetAbs]
            : targetStat.isDirectory()
              ? await collectUiFiles(realTarget, maxFiles)
              : []
        }
      }
    } catch {
      files = []
    }
  }

  const cssTokens: Record<string, string> = {}
  const scopedCssColorTokens = new Map<string, Map<string, string>>()
  const buckets: WorkspaceScanBuckets = {
    rawHexDrift: [],
    tailwindArbitrary: [],
    missingAria: [],
    layoutRisks: [],
    placeholderCopy: []
  }
  let scannedFiles = 0

  for (const absFile of files) {
    const loaded = await readContainedFileText(
      absFile,
      resolvedCwd,
      MAX_SCAN_FILE_BYTES,
      canonicalCwd
    )
    if (!loaded) {
      continue
    }
    scannedFiles += 1
    const rel = path.relative(canonicalCwd, loaded.realPath) || path.basename(loaded.realPath)
    scanSingleUiFile(
      rel,
      path.extname(loaded.realPath).toLowerCase(),
      loaded.text,
      cssTokens,
      scopedCssColorTokens,
      buckets
    )
  }

  const contrastChecks = evaluateCssTokenAutoContrast(scopedCssColorTokens)
  const contrastFailures = contrastChecks.filter((check) => !check.pass).length
  const rawHexLines = new Set(
    buckets.rawHexDrift.map((finding) => `${finding.file}:${finding.line}`)
  )
  const nonColorArbitraryCount = buckets.tailwindArbitrary.filter(
    (finding) => !rawHexLines.has(`${finding.file}:${finding.line}`)
  ).length

  const allFindings: WorkspaceFinding[] = [
    ...buckets.rawHexDrift,
    ...buckets.tailwindArbitrary,
    ...buckets.missingAria,
    ...buckets.layoutRisks,
    ...buckets.placeholderCopy
  ].sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line)

  const baselineJury = evaluateDesignJury({
    target: options?.targetPath || path.basename(resolvedCwd) || 'workspace',
    scannedFiles,
    rawHexCount: buckets.rawHexDrift.length,
    arbitraryEscapeCount: nonColorArbitraryCount,
    contrastFailures,
    missingAriaCount: buckets.missingAria.length,
    layoutRiskCount: buckets.layoutRisks.length,
    placeholderCopyCount: buckets.placeholderCopy.length,
    findings: allFindings
  })

  return {
    scannedFiles,
    cssTokens,
    ...buckets,
    contrastChecks,
    allFindings,
    baselineJury
  }
}
