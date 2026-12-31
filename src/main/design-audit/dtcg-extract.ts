// Adapted from can1357/oh-my-pi (MIT, see resources/licenses/oh-my-pi/LICENSE)
// and Ceruden design, hygiene, and open-weight runner modules.

import * as fs from 'node:fs/promises'
import * as path from 'node:path'
import { readContainedFileText } from '../security-hygiene/contained-fs'
import { isPathWithin, resolveCanonical } from '../security-hygiene/scrub-and-guards'
import {
  classifyCssVar,
  CSS_CUSTOM_PROP_ANY_RE,
  CSS_VAR_REF_RE,
  extractTailwindConfigTokens,
  GROUP_DTCG_TYPE,
  humanizeTokenName,
  stripCssComments,
  type ExtractedTokenGroup
} from './dtcg-extract-rules'
import type { DtcgExtractionResult } from './token-types'
import { parseCssColorToRgb, rgbToHex } from './wcag-contrast'
import { collectUiFiles } from './workspace-scan-files'

const MAX_DTCG_FILE_BYTES = 128 * 1024

export async function extractWorkspaceDtcgTokens(
  cwd: string,
  options?: { readonly targetPath?: string; readonly maxFiles?: number }
): Promise<DtcgExtractionResult> {
  const rawMax = options?.maxFiles ?? 120
  const maxFiles = Number.isFinite(rawMax) ? Math.max(1, Math.min(2000, Math.floor(rawMax))) : 120
  const resolvedCwd = path.resolve(cwd)
  const canonicalCwd = await resolveCanonical(resolvedCwd)
  const targetAbs = options?.targetPath
    ? path.resolve(resolvedCwd, options.targetPath)
    : resolvedCwd

  let uiFiles: string[] = []
  let pass3Root: string | null = null
  if (isPathWithin(targetAbs, resolvedCwd) || isPathWithin(targetAbs, canonicalCwd)) {
    try {
      const realTarget = await fs.realpath(targetAbs)
      if (isPathWithin(realTarget, canonicalCwd)) {
        const stat = await fs.lstat(targetAbs)
        if (!stat.isSymbolicLink() || !options?.targetPath) {
          const targetStat = stat.isSymbolicLink() ? await fs.stat(realTarget) : stat
          if (targetStat.isFile()) {
            uiFiles = [targetAbs]
          } else if (targetStat.isDirectory()) {
            pass3Root = realTarget
            uiFiles = await collectUiFiles(realTarget, maxFiles)
          }
        }
      }
    } catch {
      uiFiles = []
    }
  }

  // Prioritize CSS/SCSS stylesheets before component files so canonical :root tokens win.
  uiFiles.sort((a, b) => {
    const aCss = a.endsWith('.css') || a.endsWith('.scss') ? 0 : 1
    const bCss = b.endsWith('.css') || b.endsWith('.scss') ? 0 : 1
    if (aCss !== bCss) {
      return aCss - bCss
    }
    return a.localeCompare(b)
  })

  const rawCssVars = new Map<string, { value: string; file: string }>()
  const sourceFileSet = new Set<string>()
  let scannedFiles = 0

  for (const absFile of uiFiles) {
    const loaded = await readContainedFileText(
      absFile,
      resolvedCwd,
      MAX_DTCG_FILE_BYTES,
      canonicalCwd
    )
    if (!loaded) {
      continue
    }
    const content = loaded.text
    scannedFiles += 1
    const rel = path.relative(canonicalCwd, loaded.realPath) || path.basename(loaded.realPath)
    const cleaned = stripCssComments(content)
    CSS_CUSTOM_PROP_ANY_RE.lastIndex = 0
    for (const match of cleaned.matchAll(CSS_CUSTOM_PROP_ANY_RE)) {
      const varName = match[1]!
      const varVal = match[2]!.trim()
      if (!rawCssVars.has(varName)) {
        rawCssVars.set(varName, { value: varVal, file: rel })
      }
    }
  }

  const groupedEntries: Record<
    ExtractedTokenGroup,
    Map<string, { $value: string; $description: string }>
  > = {
    color: new Map(),
    spacing: new Map(),
    radius: new Map(),
    fontSize: new Map(),
    fontFamily: new Map(),
    shadow: new Map()
  }

  const varToDtcgPath = new Map<string, { group: ExtractedTokenGroup; key: string }>()

  const addToken = (
    group: ExtractedTokenGroup,
    rawName: string,
    value: string,
    sourceLabel: string
  ): string => {
    const baseKey = humanizeTokenName(rawName, group)
    const map = groupedEntries[group]
    let key = baseKey
    let suffix = 2
    while (map.has(key) && map.get(key)!.$value !== value) {
      key = `${baseKey}-${suffix}`
      suffix += 1
    }
    if (!map.has(key)) {
      map.set(key, {
        $value: value,
        $description: `Extracted from ${sourceLabel}`
      })
    }
    return key
  }

  // Pass 1: classify concrete CSS custom properties.
  const pendingAliases: { varName: string; targetVar: string; fallback?: string; file: string }[] =
    []
  for (const [varName, entry] of rawCssVars.entries()) {
    const val = entry.value.replace(/\s*!important\s*$/i, '').trim()
    const varRef = CSS_VAR_REF_RE.exec(val)
    if (varRef) {
      pendingAliases.push({
        varName,
        targetVar: varRef[1]!,
        fallback: varRef[2]?.trim(),
        file: entry.file
      })
      continue
    }
    const classified = classifyCssVar(varName, val)
    if (!classified) {
      continue
    }
    const key = addToken(classified.group, varName, classified.value, `${varName} (${entry.file})`)
    varToDtcgPath.set(varName, { group: classified.group, key })
    sourceFileSet.add(entry.file)
  }

  // Pass 2: resolve var(--other) aliases into true W3C DTCG {group.token} references.
  for (const item of pendingAliases) {
    const target = varToDtcgPath.get(item.targetVar)
    if (target) {
      const key = addToken(
        target.group,
        item.varName,
        `{${target.group}.${target.key}}`,
        `${item.varName} (${item.file})`
      )
      varToDtcgPath.set(item.varName, { group: target.group, key })
      sourceFileSet.add(item.file)
      continue
    }
    if (item.fallback) {
      const classified = classifyCssVar(item.varName, item.fallback)
      if (classified) {
        const key = addToken(
          classified.group,
          item.varName,
          classified.value,
          `${item.varName} (${item.file})`
        )
        varToDtcgPath.set(item.varName, { group: classified.group, key })
        sourceFileSet.add(item.file)
      }
    }
  }

  // Pass 3: scan optional theme files (tailwind.config.* and theme.json) at workspace root / src.
  const themeCandidates = [
    'tailwind.config.ts',
    'tailwind.config.js',
    'tailwind.config.mjs',
    'tailwind.config.cjs',
    'theme.json',
    path.join('src', 'theme.json')
  ]
  for (const relCandidate of pass3Root ? themeCandidates : []) {
    const absCandidate = path.join(pass3Root!, relCandidate)
    try {
      const loaded = await readContainedFileText(
        absCandidate,
        resolvedCwd,
        MAX_DTCG_FILE_BYTES,
        canonicalCwd
      )
      if (!loaded) {
        continue
      }
      const content = loaded.text
      scannedFiles += 1
      const rel = path.relative(canonicalCwd, loaded.realPath) || relCandidate
      if (relCandidate.endsWith('.json')) {
        const parsed = JSON.parse(content) as Record<string, unknown>
        const colorBags = [parsed.vars, parsed.colors].filter(
          (bag): bag is Record<string, unknown> =>
            Boolean(bag && typeof bag === 'object' && !Array.isArray(bag))
        )
        for (const bag of colorBags) {
          for (const [k, v] of Object.entries(bag)) {
            if (typeof v !== 'string') {
              continue
            }
            const rgb = parseCssColorToRgb(v, { requireOpaque: true })
            if (rgb) {
              addToken('color', k, rgbToHex(rgb), `${k} (${rel})`)
              sourceFileSet.add(rel)
            }
          }
        }
      } else {
        const beforeCount =
          groupedEntries.color.size + groupedEntries.spacing.size + groupedEntries.radius.size
        extractTailwindConfigTokens(content, rel, addToken)
        const afterCount =
          groupedEntries.color.size + groupedEntries.spacing.size + groupedEntries.radius.size
        if (afterCount > beforeCount) {
          sourceFileSet.add(rel)
        }
      }
    } catch {
      // Optional theme file missing or unreadable
    }
  }

  const document: Record<string, unknown> = {}
  const groupOrder: ExtractedTokenGroup[] = [
    'color',
    'spacing',
    'radius',
    'fontSize',
    'fontFamily',
    'shadow'
  ]
  let tokenCount = 0

  for (const group of groupOrder) {
    const entries = groupedEntries[group]
    if (entries.size === 0) {
      continue
    }
    const groupObj: Record<string, unknown> = { $type: GROUP_DTCG_TYPE[group] }
    for (const key of [...entries.keys()].sort((a, b) => a.localeCompare(b))) {
      groupObj[key] = entries.get(key)!
      tokenCount += 1
    }
    document[group] = groupObj
  }

  return {
    document,
    tokenCount,
    scannedFiles,
    sourceFiles: [...sourceFileSet].sort((a, b) => a.localeCompare(b)),
    groups: {
      color: groupedEntries.color.size,
      spacing: groupedEntries.spacing.size,
      radius: groupedEntries.radius.size,
      fontSize: groupedEntries.fontSize.size,
      fontFamily: groupedEntries.fontFamily.size,
      shadow: groupedEntries.shadow.size
    }
  }
}
